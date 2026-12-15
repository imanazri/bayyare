// scootch/vite ships as plain JS without types. Dev-only notes endpoint for Scootch.
declare module "scootch/vite" {
  import type { Plugin } from "vite";
  export default function scootchNotes(options?: { path?: string; dir?: string }): Plugin;
}
