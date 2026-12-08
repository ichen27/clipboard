// Which form the address names, kept up to date as the person moves between screens.
import { useSyncExternalStore } from "react";
import { formId } from "./form.js";

// The kit says so with this event when it shows another screen without loading the page.
const MOVED = "slice:moved";
const watch = (changed) => {
  window.addEventListener("popstate", changed);
  window.addEventListener(MOVED, changed);
  return () => {
    window.removeEventListener("popstate", changed);
    window.removeEventListener(MOVED, changed);
  };
};

/** The f in the address, or "" when there is none. */
export function useFormId() {
  return useSyncExternalStore(watch, () => formId(window.location.search));
}
