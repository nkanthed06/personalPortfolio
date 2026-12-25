// Stable workspace coordinates. Never change counts when sampling a smaller viewport.
export const regions = {
  page: [53, 163],
  top: [53, 25],
  nav: [53, 3],
  bio: [41, 10],
  experience: [41, 24],
  projects: [41, 33],
  skills: [41, 17],
  education: [41, 6],
  contact: [27, 22],
  footer: [41, 7],
};
export const sections = ["top", "bio", "experience", "projects", "skills", "education", "contact"];
export const entries = {
  experience: ["amazon", "ibm", "sanquest", "lemn"],
  projects: ["tokenlenz", "reviewready", "jobs", "crime", "power", "boston"],
};
export const parts = {
  top: { title: "h1", koi: ".pond" },
  nav: {
    work: 'a[href="#experience"]',
    projects: 'a[href="#projects"]',
    skills: 'a[href="#skills"]',
    contact: 'a[href="#contact"]',
  },
  bio: {
    title: "h2",
    year: ".small",
    intro: "div:nth-child(2) p:first-child",
    stack: "div:nth-child(2) p.small",
  },
  experience: { title: "h2", dates: ":scope > div:first-child > p" },
  projects: { title: "h2", dates: ":scope > div:first-child > p" },
  skills: {
    title: "h2",
    ...Object.fromEntries(
      ["languages", "ml", "web", "infra"].flatMap((key, i) => [
        [key + "-title", "dt:nth-of-type(" + (i + 1) + ")"],
        [key, "dd:nth-of-type(" + (i + 1) + ")"],
      ]),
    ),
  },
  education: {
    title: "h2",
    school: "h3",
    university: "h3 a",
    degree: "p:nth-of-type(1)",
    specialization: "p:nth-of-type(2)",
    dates: "p:nth-of-type(3)",
  },
  contact: {
    title: "h2",
    intro: "p",
    email: "a:nth-child(1)",
    github: "a:nth-child(2)",
    linkedin: "a:nth-child(3)",
  },
  footer: { home: "a", copyright: "span:nth-of-type(1)", location: "span:nth-of-type(2)" },
};

export function entryParts(region, key) {
  const common = {
    summary: "summary",
    label: ".record",
    dates: ".record .small",
    type: ".description",
    note: ".note",
    tools: "p.small",
  };
  return region === "experience"
    ? {
        ...common,
        place: ".place",
        ...(key !== "sanquest" ? { employer: ".place a:first-of-type" } : {}),
        ...(["amazon", "ibm"].includes(key) ? { team: ".place a:nth-of-type(2)" } : {}),
        first: "li:nth-child(1)",
        second: "li:nth-child(2)",
        third: "li:nth-child(3)",
      }
    : { ...common, about: ".note p:first-child", source: ".source", repo: ".source a" };
}

export const anchorNames = new Set(Object.keys(regions));
export const entryNames = new Set();
const add = (prefix, map) => Object.keys(map).forEach((name) => anchorNames.add(prefix + "." + name));
for (const [name, map] of Object.entries(parts)) add(name, map);
for (const [region, keys] of Object.entries(entries))
  for (const key of keys) {
    const id = region + "." + key;
    anchorNames.add(id);
    entryNames.add(id);
    add(id, entryParts(region, key));
  }
export const fraction = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
export const validPoint = (p) =>
  !!p &&
  anchorNames.has(p.anchor) &&
  fraction(p.x) &&
  fraction(p.y) &&
  Number.isSafeInteger(p.t) &&
  p.t > 0;
export const regionOf = (id) => id.split(".")[0];
export const constrain = (n) => Math.max(0, Math.min(1, n));
export const palette = [
  "#b54932",
  "#165a90",
  "#177461",
  "#6c5098",
  "#aa6420",
  "#9f436b",
  "#326886",
  "#426537",
];
