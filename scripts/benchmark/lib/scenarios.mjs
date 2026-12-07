/** Shared student activity mix for the runner and the tool-validation preflight. */
export function buildScenarios({ skipWrites = false, baseUrl = "" } = {}) {
  return [
    { key: "dashboard", section: "dashboard", weight: 12, build: () => ({ path: "/dashboard" }) },
    { key: "courses", section: "courses", weight: 8, build: () => ({ path: "/dashboard/courses" }) },
    {
      key: "course-detail",
      section: "courses",
      weight: 10,
      build: (c, r) => {
        const id = pick(c.courses, r);
        return id ? { path: `/dashboard/courses/${id}` } : null;
      },
    },
    {
      key: "session-detail",
      section: "sessions",
      weight: 10,
      build: (c, r) => {
        const id = pick(c.sessions, r);
        return id ? { path: `/dashboard/sessions/${id}` } : null;
      },
    },
    {
      key: "material-download",
      section: "files",
      weight: 6,
      build: (c, r) => {
        const id = pick(c.materials, r);
        return id ? { path: `/api/files/${id}` } : null;
      },
    },
    {
      key: "notifications-page",
      section: "notifications",
      weight: 6,
      build: () => ({ path: "/dashboard/notifications" }),
    },
    {
      key: "notifications-api",
      section: "notifications",
      weight: 8,
      build: () => ({ path: "/api/notifications", headers: { accept: "application/json" } }),
    },
    {
      key: "notification-read",
      section: "notifications",
      weight: 3,
      build: () =>
        skipWrites
          ? null
          : {
              path: "/api/notifications",
              method: "POST",
              body: JSON.stringify({ all: true }),
              headers: {
                "content-type": "application/json",
                origin: baseUrl,
                accept: "application/json",
              },
            },
    },
    { key: "assignments", section: "assignments", weight: 8, build: () => ({ path: "/dashboard/assignments" }) },
    {
      key: "assignment-detail",
      section: "assignments",
      weight: 6,
      build: (c, r) => {
        const id = pick(c.assignments, r);
        return id ? { path: `/dashboard/assignments/${id}` } : null;
      },
    },
    { key: "attendance", section: "attendance", weight: 6, build: () => ({ path: "/dashboard/attendance" }) },
    { key: "tickets", section: "messages", weight: 5, build: () => ({ path: "/dashboard/tickets" }) },
    {
      key: "ticket-detail",
      section: "messages",
      weight: 3,
      build: (c, r) => {
        const id = pick(c.tickets, r);
        return id ? { path: `/dashboard/tickets/${id}` } : { path: "/dashboard/tickets" };
      },
    },
    { key: "competitions", section: "competitions", weight: 5, build: () => ({ path: "/dashboard/competitions" }) },
    {
      key: "competition-detail",
      section: "competitions",
      weight: 3,
      build: (c, r) => {
        const id = pick(c.competitions, r);
        return id ? { path: `/dashboard/competitions/${id}` } : { path: "/dashboard/competitions" };
      },
    },
    {
      key: "leaderboard",
      section: "competitions",
      weight: 3,
      build: () => ({ path: "/dashboard/competitions/leaderboard" }),
    },
    { key: "progress", section: "progress", weight: 4, build: () => ({ path: "/dashboard/progress" }) },
    { key: "badges", section: "badges", weight: 2, build: () => ({ path: "/dashboard/badges" }) },
    { key: "schedule", section: "schedule", weight: 2, build: () => ({ path: "/dashboard/schedule" }) },
    { key: "account", section: "account", weight: 2, build: () => ({ path: "/account" }) },
  ];
}

function pick(list, random) {
  if (!list || list.length === 0) return null;
  return list[Math.floor(random() * list.length) % list.length];
}

export function makeChooser(scenarios) {
  const total = scenarios.reduce((sum, s) => sum + s.weight, 0);
  return (random) => {
    let roll = random() * total;
    for (const scenario of scenarios) {
      roll -= scenario.weight;
      if (roll <= 0) return scenario;
    }
    return scenarios[0];
  };
}
