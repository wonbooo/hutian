import type { NativeDesktop } from "../../desktop/src/shared/native";

declare global {
  interface Window {
    hutianDesktop?: NativeDesktop;
  }
}
