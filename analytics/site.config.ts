// The only file in analytics/ that knows about this website.
import type { ReportConfig } from "./core/report.ts";

const projects = ["tokenlenz", "reviewready", "jobs", "crime", "power", "boston"].map((p) => "projects." + p);
export const site: ReportConfig & { name: string; anchorAttribute: string; names: Record<string, string> } = {
  name: "Nirav Kanthed",
  anchorAttribute: "data-live-anchor",
  sections: ["top", "experience", "projects", "about"],
  projects,
  conversions: {
    // Add the anchor here once the site links to a resume.
    "Resume downloads": [],
    "GitHub clicks": ["about.github", ...projects.map((p) => p + ".repo")],
    "Contact clicks": ["about.email", "about.linkedin"],
  },
  names: {
    top: "Home", "top.koi": "Koi", "top.title": "Name", experience: "Experience", projects: "Projects", about: "About",
    "experience.amazon": "Amazon", "experience.ibm": "IBM", "experience.sanquest": "SanQuest", "experience.lemn": "Lemn Lab",
    "projects.tokenlenz": "TokenLenz", "projects.reviewready": "ReviewReady", "projects.jobs": "Job Tracker",
    "projects.crime": "San Diego Crime Map", "projects.power": "U.S. Power Outages", "projects.boston": "Boston Bike Explorer",
  },
};

/** "projects.jobs.repo" becomes "Job Tracker, repo". */
export function label(id: string): string {
  if (site.names[id]) return site.names[id];
  const cut = id.lastIndexOf(".");
  return cut < 0 ? id : `${label(id.slice(0, cut))}, ${id.slice(cut + 1)}`;
}
