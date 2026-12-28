// Asks for consent and starts the recorder in analytics/. The recorder is a separate
// file that only people who accept ever download.
import { sections } from "./schema.js";

const endpoint = "/api/insights",
  choiceKey = "insights.choice.v1";
let memory = null;
function read() {
  try {
    return localStorage.getItem(choiceKey);
  } catch {
    return memory;
  }
}
function save(value) {
  memory = value;
  try {
    localStorage.setItem(choiceKey, value);
  } catch {}
}
const sdk = () => import("../../analytics/sdk/index.ts");

export async function insights() {
  // The dashboard shows this page in a frame. That is not a visit.
  if (window.top !== window || !/^https?:$/.test(location.protocol)) return;
  const note = document.getElementById("privacy-note"),
    settings = document.getElementById("privacy-settings"),
    text = note.querySelector("span"),
    question = text.innerHTML;
  let recorder = null,
    wanted = false,
    timer;

  async function start() {
    wanted = true;
    if (recorder) return;
    try {
      const { Recorder } = await sdk();
      // The choice can change while the file loads.
      if (!wanted || recorder) return;
      recorder = new Recorder({
        endpoint,
        sections,
        anchorAttribute: "data-live-anchor",
        privateSelector: "[data-private]",
        interactiveSelector: ".pond",
        build: import.meta.env?.VITE_BUILD_ID || "dev",
      });
    } catch {} // The site works the same without it.
  }
  async function stop() {
    wanted = false;
    recorder?.stop();
    recorder = null;
    try {
      return await (await sdk()).forget(endpoint);
    } catch {
      return false;
    }
  }
  function show() {
    clearTimeout(timer);
    text.innerHTML = question;
    note.lastElementChild.hidden = false;
    note.hidden = false;
  }
  function say(message) {
    text.textContent = message;
    note.lastElementChild.hidden = true;
    note.hidden = false;
    timer = setTimeout(() => (note.hidden = true), 5000);
  }
  settings.addEventListener("click", () => {
    show();
    note.querySelector("button").focus();
  });
  note.addEventListener("click", async (e) => {
    const choice = e.target.dataset?.choice;
    if (!choice) return;
    const before = read();
    save(choice);
    note.hidden = true;
    if (note.contains(document.activeElement)) settings.focus({ preventScroll: true });
    if (choice === "accept") return start();
    const done = await stop();
    if (before === "accept")
      say(
        done
          ? "Recording is off, and your recordings were deleted."
          : "Recording is off. Your recordings will be deleted the next time you visit.",
      );
  });
  // Follow a choice made in another tab.
  addEventListener("storage", (e) => {
    if (e.key !== choiceKey && e.key !== null) return;
    note.hidden = true;
    if (read() === "accept") start();
    else stop();
  });

  const choice = read();
  if (choice === "accept" || choice === "decline") {
    settings.hidden = false;
    // Declining again finishes a deletion that could not reach the server.
    if (choice === "accept") start();
    else if (hasRecordings()) stop();
    return;
  }
  // Ask only where there is something to ask about, so static copies stay quiet.
  try {
    const res = await fetch(endpoint + "/status", { cache: "no-store" });
    if (res.status !== 204) return;
  } catch {
    return;
  }
  settings.hidden = false;
  show();
}
function hasRecordings() {
  try {
    return localStorage.getItem("insights.recorded.v1") !== null;
  } catch {
    return false;
  }
}
