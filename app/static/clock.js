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

function drawWeather() {
  const w = state.weather;
  document.getElementById("weather").textContent = w
    ? `${w.city} ${w.temp}${w.unit}, ${w.text}, feels like ${w.feels}${w.unit}` : "";
}

function drawPilots() {
  document.getElementById("pilots").replaceChildren(...state.pilots.map((pilot) => {
    const section = make("section");
    section.append(make("h2", pilot.name));
    if (!pilot.ok) section.append(make("p", "Calendar not connected", "bad"));
    if (pilot.error) section.append(make("p", pilot.error, "bad"));
    for (const status of pilot.status) section.append(make("p", `Today: ${status}`));
    if (!pilot.date) {
      section.append(make("p", "No upcoming flights"));
      return section;
    }
    const day = format(new Date(pilot.date), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
    section.append(make("p", pilot.today ? `Today, ${day}` : `Next flight day: ${day}`));
    for (const leg of pilot.legs) {
      const row = make("article");
      for (const field of pilot.fields) {
        if (!leg[field]) continue;
        const label = { departure: "Dep ", arrival: "Arr ", report: "Report " }[field] || "";
        const airport = leg[`${field}_name`];
        row.append(make("span", label + leg[field] + (airport ? ` (${airport})` : ""), field));
      }
      if (leg.deadhead) row.append(make("span", "DH"));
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
    drawWeather();
  } catch (error) {
    console.error(error);
  }
  setTimeout(refresh, seconds * 1000);
}

refresh();
setInterval(drawZones, 1000);
