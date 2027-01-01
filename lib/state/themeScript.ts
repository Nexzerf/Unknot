export const PREFS_KEY = "unknot-prefs";

/** Runs before first paint so the page never flashes in the wrong theme. */
export const THEME_SCRIPT = `try{var t=(JSON.parse(localStorage.getItem("${PREFS_KEY}"))||{}).theme;if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){}`;
