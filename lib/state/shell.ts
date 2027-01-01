import { Store } from "@/lib/utils/store";

/** True while Practice Studio fills the screen: hides navigation and pauses Guardian. */
export const studioActive = new Store(false);
/** Opens the red-flag screening from anywhere. */
export const screeningOpen = new Store(false);
