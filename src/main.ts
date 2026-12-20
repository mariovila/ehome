import "./styles/base.css";
import "./styles/mobile.css";
import "./styles/family.css";
import "./styles/panel.css";
import "./styles/site.css";
import "./styles/extra.css";
import "./styles/sim.css";

import "./apps/caregiver/caregiver-app";
import "./apps/family/family-app";
import "./apps/technician/technician-app";
import "./apps/panel/panel-app";
import "./apps/car/car-app";
import "./apps/doctor/doctor-app";
import "./apps/site/home-view";
import "./apps/site/board-view";
import "./apps/site/stories-view";
import "./apps/site/system-view";
import "./apps/site/sim-bar";
import "./apps/site/house-view";
import "./apps/site/control-view";
import "./app-root";
import { store } from "./state/store";
import { sim } from "./sim/engine";

// El reloj y el motor de la simulación arrancan antes de pintar nada.
sim.start();

// Enlaces directos a un escenario, para demos: ?escenario=no-se-levanta&saltar=150&velocidad=60&reproducir=1
{
  const q = new URLSearchParams(window.location.search);
  const id = q.get("escenario");
  if (id) {
    sim.load(id);
    if (q.get("velocidad")) sim.setSpeed(Number(q.get("velocidad")));
    if (q.get("saltar")) sim.jump(Number(q.get("saltar")));
    if (q.get("auto") === "0") sim.setAuto(false);
    if (q.get("reproducir") === "1") sim.play(true);
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  }
}

if (import.meta.env.DEV) Object.assign(window as object, { ehome: store, sim });

document.getElementById("app")!.innerHTML = "<app-root></app-root>";
