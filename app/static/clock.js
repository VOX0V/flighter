const main = document.querySelector("main");
let state = null;

const make = (tag, text, className) => {
  const node = document.createElement(tag);
  node.textContent = text ?? "";
  if (className) node.className = className;
  return node;
};

function format(value, options, locale = "en-GB") {
  try {
    return new Intl.DateTimeFormat(locale, options).format(value);
  } catch {
    return "--";
  }
}

const fill = (template, values) => String(template || "").replace(/\{(\w+)\}/g,
  (_, key) => (values[key] === null || values[key] === undefined || values[key] === "" ? "--" : values[key]));

function fitScreen() {
  const screen = state?.clock.screen || {};
  const width = screen.width || 1133;
  const height = screen.height || 744;
  const scale = Math.min(innerWidth / width, innerHeight / height);
  main.style.width = `${width}px`;
  main.style.height = `${height}px`;
  main.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

function drawZones() {
  if (!state) return;
  const { zones = [], show_seconds: seconds } = state.clock;
  const now = new Date();
  const dayIn = (timeZone) => format(now, { timeZone }, "en-CA");
  const home = zones[0] ? dayIn(zones[0].timezone) : "";
  document.getElementById("date").textContent = zones[0] ? format(now, {
    timeZone: zones[0].timezone, weekday: "long", day: "numeric", month: "long",
  }) : "";
  document.getElementById("zones").replaceChildren(...zones.map((zone) => {
    const box = make("div");
    const time = make("time", format(now, {
      timeZone: zone.timezone, hour: "2-digit", minute: "2-digit",
      second: seconds ? "2-digit" : undefined, hourCycle: "h23",
    }));
    const day = dayIn(zone.timezone);
    if (day !== "--" && day !== home) time.append(make("sup", day > home ? "+1" : "-1"));
    box.append(make("h2", zone.label), time);
    return box;
  }));
}

function drawPilot(pilot) {
  const layout = state.clock.layout || {};
  const section = make("section");
  const line = (text, className) => section.append(make("p", text, className));
  section.append(make("h2", pilot.name));
  if (!pilot.ok) line("Calendar not connected", "bad");
  if (pilot.error) line(pilot.error, "bad");
  for (const status of pilot.status) line(`Today: ${status}`);
  if (!pilot.date || !pilot.duty) {
    line("No upcoming flights", "dim");
    return section;
  }
  const day = format(new Date(pilot.date), { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
  line(pilot.today ? `Today, ${day}` : `Next flight day: ${day}`, "dim");
  line(fill(layout.report, pilot.duty));
  pilot.legs.forEach((leg, index) => {
    line(fill(layout.leg, leg) + (leg.deadhead ? " (DH)" : ""), "leg");
    line(fill(index < pilot.legs.length - 1 ? layout.times : layout.times_last, leg), "dim");
  });
  line(fill(layout.end, pilot.duty), "totals");
  line(fill(layout.totals, pilot.duty));
  const hotel = pilot.legs[pilot.legs.length - 1];
  if (hotel.hotel) line(fill(layout.hotel, hotel), "dim");
  return section;
}

function draw() {
  fitScreen();
  drawZones();
  const w = state.weather;
  document.getElementById("weather").textContent = w
    ? `${w.city} ${w.temp}${w.unit}, ${w.text}, feels like ${w.feels}${w.unit}` : "";
  const sections = state.pilots.map(drawPilot);
  document.getElementById("pilots").replaceChildren(...sections);
  for (const section of sections) {
    for (let size = 16; size > 9 && section.scrollHeight > section.clientHeight; size -= 0.5) {
      section.style.fontSize = `${size - 0.5}px`;
    }
  }
}

async function refresh() {
  let seconds = 30;
  try {
    const response = await fetch(main.dataset.state, { cache: "no-store" });
    if (!response.ok) throw new Error(response.status);
    state = await response.json();
    seconds = state.clock.refresh_seconds || 30;
    draw();
  } catch (error) {
    console.error(error);
  }
  setTimeout(refresh, seconds * 1000);
}

addEventListener("resize", () => state && fitScreen());
refresh();
setInterval(drawZones, 1000);
