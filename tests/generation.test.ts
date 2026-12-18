import { Database } from "bun:sqlite";
import { afterEach, expect, mock, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { z } from "zod";
import * as schema from "../server/src/schema";
import journal from "../drizzle/meta/_journal.json";

mock.module("@hatch/space-sdk", () => ({ z, defineAction: (a: unknown) => a }));
const { Actions } = await import("../server/src/actions");
const angles = ["front","deg30","deg60","right","deg120","deg150","back","deg210","deg240","left","deg300","deg330"] as const;
const open: Database[] = [];
afterEach(() => { for (const db of open.splice(0)) db.close(); });
const image = (label: string) => ({dataBase64: Buffer.from(label).toString("base64"),mimeType:"image/png"});
const empty = {outerId:null, topsId:null, bottomsId:null, shoesId:null, bagId:null, necklaceId:null, capId:null, eyewearId:null};

async function setup(legacy = false) {
  const sqlite = new Database(":memory:");
  open.push(sqlite);
  for (const {tag} of journal.entries) {
    if (legacy && tag.startsWith("0007")) {
      sqlite.exec("INSERT INTO profile(id,updated_at,saved_avatar_at,saved_avatar_front_blob_key,avatar_blob_key,appearance_desc) VALUES(1,1,1,'old','old','description')");
    }
    sqlite.exec(await Bun.file(import.meta.dir + "/../drizzle/" + tag + ".sql").text());
  }
  const db = drizzle(sqlite, {schema});
  const blobs = new Map<string,string>();
  const messages: string[] = [];
  const ctx = {
    db:()=>db, slug:"test", spaceDir:"/test", invalidateQueries(){},
    agent: {
      async spawnTask(text:string){messages.push(text); return {ok:true,taskId:String(messages.length)}},
      async status(){return {status:"running"}}
    },
    blobs: {
      async put(key:string,data:Buffer){blobs.set(key,data.toString())},
      async delete(key:string){blobs.delete(key)},
      async getUrl(key:string){return blobs.get(key) ?? key}
    },
    inference:{async complete(){return {description:"description"}}}
  };
  async function run<K extends keyof typeof Actions>(name:K, args:unknown={}) {
    const a=Actions[name];
    return a.response.parse(await a.handler(ctx as never,a.request.parse(args) as never)) as z.infer<typeof Actions[K]["response"]>;
  }
  const state=()=>run("getState");
  const save=(jobId:number,angle:string,label:string)=>run("saveGeneratedView",{jobId,angle,image:image(label+angle)});
  const fill=async(id:number,label:string, start=0)=>{for(const angle of angles.slice(start)) await save(id,angle,label)};
  const avatar=async(label:string)=>{
    const {job}=await run("requestAvatarGeneration");
    await fill(job.id,label);
    await run("saveAvatar");
  };
  const vary=async()=>{
    await run("updateProfile",{hairstyle:"short"});
    return run("requestAvatarVariation");
  };
  const item=()=>db.insert(schema.items).values({category:"tops",sourceBlobKey:"shirt",garmentDesc:"tee",sizeLabel:"M",dimensionsText:"65cm",fitNote:"65 cm long"}).returning().get();
  if(!legacy) {await run("uploadProfilePhotos",{images:[image("photo")]});await avatar("A")}
  return {ctx,db,sqlite,run,state,save,fill,avatar,vary,item,blobs,messages};
}

for(const action of ["cancelGenerationJob","failGenerationJob"] as const) {
  test("early confirmation, "+action+", resume and publish once",async()=>{
    const t=await setup();
    const {variation,job}=await t.vary();
    await t.save(job!.id,"front","B");
    const confirm=()=>t.run("confirmVariation",{variationId:variation.id});
    expect((await t.state()).profile!.savedAvatarViews.front).toBe("Afront");
    await confirm();
    expect((await t.state()).profile!.savedAvatarViews.front).toBe("Afront");
    await t.run(action,{jobId:job!.id,error:"test"});
    expect((await t.state()).profile!.appliedVariationId).toBeNull();
    await expect(confirm()).rejects.toThrow();
    const next=await t.vary();
    expect(next.job!.expectedCount).toBe(11);
    await confirm();
    await t.fill(next.job!.id,"B",1);
    const profile=(await t.state()).profile!;
    expect(Object.values(profile.savedAvatarViews)).toEqual(angles.map(a=>"B"+a));
    expect(profile.appliedVariationId).toBeNull();
    await t.run("updateProfile",{hairstyle:"keep"});
    const cached=await t.run("requestAvatarVariation");
    expect(cached.cached).toBe(true);
    await t.run("confirmVariation",{variationId:cached.variation.id});
    expect((await t.state()).profile!.savedAvatarViews.front).toBe("Afront");
  });
}

test("new identity rejects prior variations and interrupted draft cannot replace old angles",async()=>{
  const t=await setup();
  const b=await t.vary();await t.fill(b.job!.id,"B");
  await t.run("updateProfile",{hairstyle:"keep"});
  const draft=(await t.run("requestAvatarGeneration")).job;
  await t.save(draft.id,"front","C");
  await expect(t.run("saveAvatar")).rejects.toThrow();
  await t.run("cancelGenerationJob",{jobId:draft.id});
  expect((await t.state()).profile!.avatarViews.front).toBe("Afront");
  await t.run("removeSavedAvatar");
  await t.avatar("C");
  expect([...t.blobs.values()]).toContain("Afront");
  await expect(t.run("confirmVariation",{variationId:b.variation.id})).rejects.toThrow();
  expect((await t.vary()).cached).toBe(false);
});

test("failed start, missing photos, partial task completion and retry",async()=>{
  const t=await setup();
  await t.run("deleteProfilePhoto",{id:1});
  await expect(t.run("requestAvatarGeneration")).rejects.toThrow();
  expect((await t.state()).jobs[0]!.status).toBe("done");
  await t.run("uploadProfilePhotos",{images:[image("other")]});
  const spawn=t.ctx.agent.spawnTask;
  t.ctx.agent.spawnTask=async()=>{throw Error("offline")};
  await expect(t.run("requestAvatarGeneration")).rejects.toThrow();
  expect((await t.state()).jobs[0]!.status).toBe("failed");
  t.ctx.agent.spawnTask=spawn;
  const [a,b]=await Promise.all([t.run("requestAvatarGeneration"),t.run("requestAvatarGeneration")]);
  expect(a.job.id).toBe(b.job.id);
  expect(t.messages.length).toBe(2);
  await t.save(a.job.id,"front","B");
  t.ctx.agent.status=async()=>({status:"completed",returnContractStatus:"satisfied"});
  expect((await t.state()).jobs[0]!.status).toBe("failed");
});

test("cancellation during blob write is terminal",async()=>{
  const t=await setup();
  const b=await t.vary();
  const initial=t.blobs.size;
  const put=t.ctx.blobs.put;
  t.ctx.blobs.put=async(k,v)=>{await put(k,v);await t.run("cancelGenerationJob",{jobId:b.job!.id})};
  const saved=await t.save(b.job!.id,"front","B");
  expect(saved.job.status).toBe("failed");
  expect(t.blobs.size).toBe(initial);
  expect((await t.run("failGenerationJob",{jobId:1,error:"late"})).job.status).toBe("done");
});

test("size revision, history deletion and late callback",async()=>{
  const t=await setup(); const i=t.item();
  const selection={...empty,topsId:i.id};
  const render=()=>t.run("requestRenderGeneration",{selection});
  const old=await render();await t.save(old.job.id,"front","M");
  await t.run("cancelGenerationJob",{jobId:old.job.id});
  const updated=await t.run("updateItem",{id:i.id,sizeLabel:"L",dimensionsText:"72cm"});
  expect(updated.item.fitNote).toBe("");
  const next=await render();expect(next.render.id).not.toBe(old.render.id);
  expect(next.job.expectedCount).toBe(12);
  expect(t.messages.at(-1)).not.toContain("65 cm");
  await t.run("deleteRender",{id:next.render.id});
  const n=t.blobs.size;await t.fill(next.job.id,"L");expect(t.blobs.size).toBe(n);
  await t.run("deleteItem",{id:i.id});
  const state=await t.state();
  expect(state.selection.topsId).toBeNull();
  expect(state.renders[0]!.topsId).toBe(i.id);
  expect(state.renders[0]!.current).toBe(false);
});

test("legacy migration, validated directions, fill then auto-start queued outfit",async()=>{
  const t=await setup(true);
  await t.run("updateProfile",{skeletonType:"natural"});
  expect((await t.state()).profile!.savedSkeletonType).toBe("wave");
  const r=await t.run("requestRenderGeneration",{selection:{...empty,topsId:t.item().id}});
  expect(r.job.status).toBe("queued");
  const fill=(await t.state()).jobs.find(j=>j.kind==="saved-avatar")!;
  await expect(t.save(fill.id,"front","wrong")).rejects.toThrow();
  await t.fill(fill.id,"A",1);
  expect((await t.state()).jobs.find(j=>j.id===r.job.id)!.status).toBe("pending");
  expect(t.messages.at(-1)).toContain("wave-type");
});

test("accessory slots: selection, prompt, integrity and deletion",async()=>{
  const t=await setup();
  const bag=t.db.insert(schema.items).values({category:"bag",sourceBlobKey:"bag",garmentDesc:"black leather crossbody bag with a wide strap",dimensionsText:"縦25cm / 横35cm / マチ12cm",fitNote:"medium bag resting at the hip"}).returning().get();
  const cap=t.db.insert(schema.items).values({category:"cap",sourceBlobKey:"cap",garmentDesc:"navy six-panel baseball cap",dimensionsText:"頭囲58cm / つば7cm",fitNote:"fitted cap"}).returning().get();
  const selection={...empty,bagId:bag.id,capId:cap.id};
  await t.run("setSelection",selection);
  expect((await t.state()).selection).toEqual(selection);
  // A bag cannot go into the cap slot.
  await expect(t.run("setSelection",{...empty,capId:bag.id})).rejects.toThrow();
  const first=await t.run("requestRenderGeneration",{selection});
  expect(first.render.bagId).toBe(bag.id);
  expect(first.render.capId).toBe(cap.id);
  expect(first.render.necklaceId).toBeNull();
  const prompt=t.messages.at(-1)!;
  expect(prompt).toContain("crossbody bag");
  expect(prompt).toContain("縦25cm");
  expect(prompt).toContain("baseball cap");
  expect(prompt).toContain("no necklace or chain");
  expect(prompt).toContain("no glasses or sunglasses");
  expect(prompt).toContain("stays on that same side of the body");
  await t.run("cancelGenerationJob",{jobId:first.job.id});
  // Removing the cap is a different combination: a new render, not reuse.
  const second=await t.run("requestRenderGeneration",{selection:{...selection,capId:null}});
  expect(second.render.id).not.toBe(first.render.id);
  expect(t.messages.at(-1)).toContain("no cap or hat");
  await t.run("cancelGenerationJob",{jobId:second.job.id});
  // Revising the bag's dimensions also invalidates the old combination.
  await t.run("updateItem",{id:bag.id,dimensionsText:"縦30cm / 横40cm / マチ14cm"});
  const third=await t.run("requestRenderGeneration",{selection});
  expect(third.render.id).not.toBe(first.render.id);
  expect(t.messages.at(-1)).toContain("縦30cm");
  await t.run("cancelGenerationJob",{jobId:third.job.id});
  // Single-item try-on of an accessory equips that slot only.
  const tryon=await t.run("requestTryOn",{id:cap.id});
  expect(t.messages.at(-1)).toContain("baseball cap");
  expect(t.messages.at(-1)).toContain("no bag");
  await t.run("cancelGenerationJob",{jobId:tryon.job.id});
  // Deleting the bag clears the current slot; history keeps its identity.
  await t.run("deleteItem",{id:bag.id});
  const state=await t.state();
  expect(state.selection.bagId).toBeNull();
  expect(state.renders.some(r=>r.bagId===bag.id)).toBe(true);
  expect(state.renders.find(r=>r.id===third.render.id)!.current).toBe(false);
});

test("hairstyle reference photo: extract, face-lock apply, cache, rename, delete",async()=>{
  const t=await setup();
  const {ref,profile}=await t.run("createHairstyleRef",{image:image("celeb"),name:"テスト風"});
  expect(ref.name).toBe("テスト風");
  expect(profile.hairstyle).toBe("photo");
  expect(profile.hairstyleRefId).toBe(ref.id);
  let state=await t.state();
  expect(state.hairstyleRefs).toHaveLength(1);
  // Face-lock variation carries the reference photo after the saved avatar,
  // with hair-only / keep-the-face wording.
  const {variation,job}=await t.run("requestAvatarVariation");
  expect(variation.hairstyle).toBe("photo");
  expect(variation.hairstyleRefId).toBe(ref.id);
  expect(variation.hairstyleRefName).toBe("テスト風");
  const prompt=t.messages.at(-1)!;
  expect(prompt).toContain("hairstyle reference photo of a DIFFERENT person");
  expect(prompt).toContain("reproduce ONLY the hairstyle");
  expect(prompt).toContain("髪型（長さ・分け目・束感・毛流れ・色味）のみを再現し");
  expect(prompt).toContain("顔は保存済みアバターの顔を維持");
  const frontSection=prompt.split("### angle: front")[1]!.split("###")[0]!;
  const refKeys=frontSection.match(/参照画像キー.*: (.+)/)![1]!.split(", ");
  expect(refKeys).toHaveLength(2);
  expect(refKeys[1]).toContain("hairstyle-ref/");
  await t.fill(job!.id,"P");
  await t.run("confirmVariation",{variationId:variation.id});
  state=await t.state();
  expect(state.profile!.savedHairstyle).toBe("photo");
  expect(state.profile!.savedHairstyleRefId).toBe(ref.id);
  expect(state.profile!.savedHairstyleRefName).toBe("テスト風");
  expect(Object.values(state.profile!.savedAvatarViews)).toEqual(angles.map(a=>"P"+a));
  // Outfit generation on the saved avatar does not need the reference photo,
  // but the render keeps the hairstyle label snapshot.
  const render=await t.run("requestRenderGeneration",{selection:{...empty,topsId:t.item().id}});
  expect(render.render.hairstyle).toBe("photo");
  expect(render.render.hairstyleRefName).toBe("テスト風");
  expect(t.messages.at(-1)).not.toContain("DIFFERENT person");
  await t.run("cancelGenerationJob",{jobId:render.job.id});
  // Rename propagates to snapshots.
  await t.run("updateHairstyleRef",{id:ref.id,name:"改名風"});
  state=await t.state();
  expect(state.profile!.savedHairstyleRefName).toBe("改名風");
  expect(state.renders[0]!.hairstyleRefName).toBe("改名風");
  // Switching to a preset and back reuses the cached photo variation.
  await t.run("updateProfile",{hairstyle:"short"});
  const short=await t.run("requestAvatarVariation");
  await t.fill(short.job!.id,"S");
  await t.run("confirmVariation",{variationId:short.variation.id});
  await t.run("updateProfile",{hairstyle:"photo",hairstyleRefId:ref.id});
  const back=await t.run("requestAvatarVariation");
  expect(back.cached).toBe(true);
  expect(back.job).toBeNull();
  await t.run("confirmVariation",{variationId:back.variation.id});
  expect((await t.state()).profile!.savedHairstyle).toBe("photo");
  // Deleting the reference keeps the saved avatar and its label; the current
  // selection reverts because the saved hairstyle was that same reference.
  await t.run("deleteHairstyleRef",{id:ref.id});
  state=await t.state();
  expect(state.hairstyleRefs).toHaveLength(0);
  expect(state.profile!.savedHairstyle).toBe("photo");
  expect(state.profile!.savedHairstyleRefName).toBe("改名風");
  expect(state.profile!.hairstyle).toBe("keep");
  expect(Object.values(state.profile!.savedAvatarViews)).toEqual(angles.map(a=>"P"+a));
});
