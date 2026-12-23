const source = document.querySelector("main").dataset.state;
let state = null;

const make = (tag, text, className) => {
  const node = document.createElement(tag);
  node.textContent = text ?? "";
  if (className) node.className = className;
  return node;
};

function format(value, options) {
  try {
    return new Intl.DateTimeFormat(options.locale || "en-GB", options).format(value);
  } catch {
    return "Invalid setting";
  }
}

function drawZones() {
  if (!state) return;
  const clock = state.clock;
  document.getElementById("zones").replaceChildren(...(clock.zones || []).map((zone) => {
    const box = make("div");
    box.append(make("h2", zone.label), make("time", format(new Date(), {
      timeZone: zone.timezone, hour: "2-digit", minute: "2-digit",
      second: clock.show_seconds ? "2-digit" : undefined, hourCycle: "h23",
    })), make("p", format(new Date(), {
      timeZone: zone.timezone, weekday: "short", day: "numeric", month: "short",
    })));
    return box;
  }));
}

function drawPilots() {
  document.getElementById("pilots").replaceChildren(...state.pilots.map((pilot) => {
    const { display } = pilot;
    const section = make("section");
    section.append(make("h2", display.title));
    if (!pilot.ok) section.append(make("p", "Calendar not connected", "bad"));
    const upcoming = pilot.events
      .filter((event) => new Date(event.end || event.start) >= new Date())
      .slice(0, display.max_events || 5);
    if (!upcoming.length) section.append(make("p", "No upcoming events"));
    for (const event of upcoming) {
      const row = make("article");
      for (const field of display.fields || []) {
        let text = event[field];
        if (text && (field === "start" || field === "end")) {
          const allDay = text.length === 10;
          text = format(new Date(text), {
            timeZone: allDay ? "UTC" : display.timezone || "UTC",
            day: "2-digit", month: "short",
            ...(allDay ? {} : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
          });
        }
        if (text) row.append(make("span", text, field));
      }
      section.append(row);
    }
    return section;
  }));
}

async function refresh() {
  let seconds = 30;
  try {
    const response = await fetch(source, { cache: "no-store" });
    if (!response.ok) throw new Error(response.status);
    state = await response.json();
    seconds = state.clock.refresh_seconds || 30;
    drawZones();
    drawPilots();
  } catch (error) {
    console.error(error);
  }
  setTimeout(refresh, seconds * 1000);
}

refresh();
setInterval(drawZones, 1000);
