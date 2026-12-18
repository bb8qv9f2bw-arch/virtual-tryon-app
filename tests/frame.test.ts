import {test, expect} from "bun:test";
import {exteriorMask, subjectBounds} from "../client/src/frame";
test("outliers do not shift framing, and pale interior pixels are preserved",()=>{
  const width=192, height=288, bg=[237,237,239];
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++){
    const body=x>=71&&x<121&&y>=18&&y<270;
    data.set(body?[32,32,32]:bg,4*(y*width+x));
  }
  const before=subjectBounds(data,width,height,bg);
  for(const y of [126,127])for(const x of [2,3])data.set([144,144,144],4*(y*width+x));
  expect(subjectBounds(data,width,height,bg)).toEqual(before);
  expect(before).toEqual({x0:71,x1:121,y0:18,y1:270});
  for(let y=75;y<150;y++)for(let x=80;x<112;x++)data.set([248,248,248],4*(y*width+x));
  const background=exteriorMask(data,width,height,bg,bg);
  expect(background(96,100)).toBe(false);
  expect(background(8,100)).toBe(true);
});
