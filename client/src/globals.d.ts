declare module "*.css";

// Present in browsers (and newer TS DOM libs) but missing from the
// pinned TypeScript DOM lib; the vendored Liquid Glass dom-snapshot
// reads it when painting a backdrop.
interface CSSStyleDeclaration {
  boxDecorationBreak: string;
}
