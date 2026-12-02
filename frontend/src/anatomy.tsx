import { memo, useId, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { ClipPath, Defs, G, Image as SvgImage, Path } from "react-native-svg";
import { ANATOMY, AnatomyRegion, FigureKey } from "@/src/anatomy-data";
import { GROUPS, groupOf, MUSCLE_LISTS } from "@/src/anatomy-groups";
import { Btn, Chip, Sheet, T } from "@/src/ui";

export type Sex = "M" | "F";
export type Hit = { id: string; district: string; focus: string; name: string };
type Zoom = { x: number; y: number; w: number; h: number };
const keyOf = (sex: Sex, view: "front" | "back"): FigureKey => `${sex === "F" ? "f" : "m"}${view === "front" ? "f" : "b"}` as FigureKey;

// Base: tavola anatomica in grigio. Memorizzata: non si ridisegna quando cambia la selezione.
const Base = memo(function Base({ k }: { k: FigureKey }) {
  const f = ANATOMY[k];
  return <SvgImage href={f.base} x={0} y={0} width={f.w} height={f.h} preserveAspectRatio="none" />;
});

/** Riquadro che contiene le zone indicate (per la lente d'ingrandimento). */
function bboxOf(regs: AnatomyRegion[], pad = 14): Zoom {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const r of regs) {
    const n = r.d.match(/-?\d+\.?\d*/g) || [];
    for (let i = 0; i + 1 < n.length; i += 2) {
      const x = parseFloat(n[i]), y = parseFloat(n[i + 1]);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}

/** Una zona è accesa se è scelto tutto il distretto ("Quadricipiti") o solo la sua parte ("Quadricipiti|Vasto laterale"). */
const partKey = (r: { district: string; focus: string; side?: string }) => `${r.district}|${r.focus || r.side || ""}`;
const isOn = (selected: string[], r: { district: string; focus: string; side?: string }) => !!r.district && (selected.includes(r.district) || selected.includes(partKey(r)) || (!!r.side && selected.includes(`${r.district}|${r.side}`)));

type Props = {
  sex: Sex;
  view: "front" | "back";
  /** distretti evidenziati (es. "Petto", "Dorsali") */
  selected?: string[];
  /** tocco su un muscolo */
  onPressRegion?: (r: Hit) => void;
  /** colori per zona: chiave = id regione oppure distretto */
  tint?: Record<string, string>;
  height?: number;
  highlight?: string;
  /** ingrandimento su un riquadro */
  zoom?: Zoom;
  /** mostra/rende cliccabili solo queste zone (distretti) */
  only?: string[];
  /** parte scelta (capo, oppure lato Destro/Sinistro): evidenzia solo quella invece di tutto il distretto */
  part?: string;
};

export function AnatomyFigure({ sex, view, selected = [], onPressRegion, tint, height = 360, highlight = "#e60000", zoom, only, part }: Props) {
  const k = keyOf(sex, view);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const clipId = `on_${k}_${uid}`;
  const f = ANATOMY[k];
  const vb = zoom || { x: 0, y: 0, w: f.w, h: f.h };
  const width = (height * vb.w) / vb.h;
  const visible = f.regions.filter((r) => !only || only.includes(r.district));
  const onRegs = visible.filter((r) => isOn(selected, r) && (!part || part === r.focus || part === r.side || selected.includes(partKey(r))));
  return (
    <Svg width={width} height={height} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}>
      <Defs>
        {/* la tavola rossa si vede solo dentro le zone selezionate */}
        <ClipPath id={clipId}>{onRegs.map((r) => <Path key={r.id} d={r.d} />)}</ClipPath>
      </Defs>
      <Base k={k} />
      {onRegs.length ? (
        <G clipPath={`url(#${clipId})`} pointerEvents="none">
          <SvgImage href={f.red} x={0} y={0} width={f.w} height={f.h} preserveAspectRatio="none" />
        </G>
      ) : null}
      {/* alone sfumato attorno ai muscoli selezionati (nessun bordo netto) */}
      {onRegs.map((r) => (
        <G key={`g${r.id}`} pointerEvents="none">
          <Path d={r.d} fill="none" stroke={highlight} strokeOpacity={0.07} strokeWidth={9} strokeLinejoin="round" />
          <Path d={r.d} fill="none" stroke={highlight} strokeOpacity={0.10} strokeWidth={6} strokeLinejoin="round" />
          <Path d={r.d} fill="none" stroke={highlight} strokeOpacity={0.14} strokeWidth={3} strokeLinejoin="round" />
        </G>
      ))}
      {visible.map((r) => {
        const t = tint?.[r.id] ?? tint?.[r.district];
        const interactive = !!onPressRegion && !!r.district;
        if (!t && !interactive) return null;
        return (
          <Path
            key={r.id}
            d={r.d}
            fill={t || "rgba(0,0,0,0.01)"}
            fillOpacity={t ? 0.55 : 1}
            onPress={interactive ? () => onPressRegion!({ id: r.id, district: r.district, focus: r.focus, name: r.name }) : undefined}
          />
        );
      })}
    </Svg>
  );
}

type Option = { label: string; district: string; focus: string };
const baseName = (n: string) => n.split(" · ")[0];
/** Scelte della lente per un gruppo: i muscoli con il loro nome vero e, dove ci sono, lato destro/sinistro/entrambi e capi. */
function lensOptions(regs: AnatomyRegion[], groupDistricts: string[]): Option[] {
  const out: Option[] = [];
  for (const d of groupDistricts) {
    const rs = regs.filter((r) => r.district === d);
    if (!rs.length) continue;
    const foci = Array.from(new Set(rs.map((r) => r.focus).filter(Boolean)));
    const sides = Array.from(new Set(rs.map((r) => r.side).filter(Boolean))) as string[];
    const base = baseName(rs[0].name);
    if (sides.length > 1) {
      out.push({ label: `${base} · entrambi`, district: d, focus: "" });
      out.push({ label: `${base} · destro`, district: d, focus: "Destro" });
      out.push({ label: `${base} · sinistro`, district: d, focus: "Sinistro" });
      foci.forEach((fo) => out.push({ label: rs.find((r) => r.focus === fo)!.name, district: d, focus: fo }));
    } else if (foci.length > 1) {
      out.push({ label: `${d} (tutto)`, district: d, focus: "" });
      foci.forEach((fo) => out.push({ label: fo, district: d, focus: fo }));
    } else {
      out.push({ label: d, district: d, focus: "" });
    }
  }
  return out;
}

const groupSided = (regs: AnatomyRegion[], district: string) => new Set(regs.filter((r) => r.district === district).map((r) => r.side).filter(Boolean)).size > 1;

/** Lente d'ingrandimento: zoom sul gruppo muscolare per scegliere tutto il gruppo o solo una parte. */
export function AnatomyLens({ visible, onClose, sex, view, groupId, selected, single, onChoose }: {
  visible: boolean; onClose: () => void; sex: Sex; view: "front" | "back"; groupId: string; selected: string[]; single?: boolean; onChoose: (district: string, focus: string) => void;
}) {
  const group = GROUPS.find((g) => g.id === groupId);
  const regs = useMemo(() => (group ? ANATOMY[keyOf(sex, view)].regions.filter((r) => group.districts.includes(r.district)) : []), [group, sex, view]);
  const zoom = useMemo(() => (regs.length ? bboxOf(regs, 26) : undefined), [regs]);
  // nell'ingrandimento restano scegliibili anche gli altri muscoli visibili (petto, trapezio, addome, ...)
  const visRegs = useMemo(() => {
    if (!zoom) return regs;
    return ANATOMY[keyOf(sex, view)].regions.filter((r) => {
      const b = bboxOf([r], 0);
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      return cx >= zoom.x && cx <= zoom.x + zoom.w && cy >= zoom.y && cy <= zoom.y + zoom.h;
    });
  }, [zoom, regs, sex, view]);
  const visDistricts = useMemo(() => {
    const own = group ? group.districts : [];
    return [...own, ...Array.from(new Set(visRegs.map((r) => r.district))).filter((d) => d && !own.includes(d))];
  }, [group, visRegs]);
  const opts = useMemo(() => {
    const all = group ? lensOptions(visRegs, visDistricts) : [];
    // senza selezione "singola" la scelta riguarda l'intero distretto: niente finta granularità
    return single ? all : all.filter((o) => !o.focus || o.focus === "");
  }, [group, visRegs, visDistricts, single]);
  const [picked, setPicked] = useState("");
  if (!group || !zoom) return null;
  const press = (district: string, focus: string) => {
    setPicked(focus);
    onChoose(district, focus);
    if (single) onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={`Lente · ${group.label}`}>
      <T muted style={{ fontSize: 12 }}>{single ? "Tocca la parte che vuoi scegliere." : "Tocca una parte per attivarla o disattivarla."}</T>
      <View style={{ alignItems: "center", backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: "#222", paddingVertical: 8 }}>
        <AnatomyFigure sex={sex} view={view} zoom={zoom} height={Math.min(340, Math.max(220, (300 * zoom.h) / zoom.w))} selected={selected} only={visDistricts}
          part={undefined} onPressRegion={(r) => press(r.district, (groupSided(visRegs, r.district) && visRegs.find((x) => x.id === r.id)?.side) || r.focus)} />
      </View>
      {MUSCLE_LISTS[group.id] ? (
        <View testID="lens-muscles" style={{ gap: 4, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: "#333" }}>
          <T style={{ fontWeight: "900", fontSize: 12 }}>Muscoli del gruppo</T>
          {MUSCLE_LISTS[group.id].map((m) => <T key={m[0]} muted style={{ fontSize: 12 }}>• <T style={{ fontWeight: "800", fontSize: 12 }}>{m[0]}</T>{m[1] ? ` — ${m[1]}` : ""}</T>)}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {opts.map((o) => {
          const on = o.focus ? selected.includes(`${o.district}|${o.focus}`) : selected.includes(o.district);
          return <Chip key={o.label} testID={`lens-option-${o.label}`} label={o.label} active={on} onPress={() => press(o.district, o.focus)} />;
        })}
      </View>
      {!single && group.districts.length > 1 ? (
        <Btn testID="lens-all" small variant="dark" icon="checkmark-done" title="Seleziona tutto il gruppo" onPress={() => group.districts.forEach((d) => { if (!selected.includes(d)) onChoose(d, ""); })} />
      ) : null}
      <Btn testID="lens-close" variant="ghost" title={single ? "Chiudi" : "Fatto"} onPress={onClose} />
    </Sheet>
  );
}

/**
 * Selettore completo: scelta sesso e vista, tocco sul muscolo. Se il muscolo appartiene a un gruppo con più parti
 * (polpacci, dorso, petto, bicipiti, addome, spalle, quadricipiti, …) si apre la lente d'ingrandimento.
 */
export function AnatomyPicker({ selected, onToggle, defaultSex = "M", height = 400, single }: {
  selected: string[]; onToggle: (district: string, focus?: string) => void; defaultSex?: Sex; height?: number; single?: boolean;
}) {
  const [sex, setSex] = useState<Sex>(defaultSex);
  const [view, setView] = useState<"front" | "back">("front");
  const [last, setLast] = useState<{ name: string; district: string } | null>(null);
  const [lens, setLens] = useState<string | null>(null);

  const press = (r: Hit) => {
    setLast({ name: r.name, district: r.district });
    const g = groupOf(r.district);
    // scelta singola: la mappa ora è precisa fino al singolo muscolo/capo, quindi si sceglie direttamente (niente lente) se non ci sono lati
    if (single && g) {
      const regsG = ANATOMY[keyOf(sex, view)].regions.filter((x) => x.district === r.district);
      if (!regsG.some((x) => x.side)) { onToggle(r.district, r.focus); return; }
    }
    if (g) {
      const regs = ANATOMY[keyOf(sex, view)].regions.filter((x) => g.districts.includes(x.district));
      if (lensOptions(regs, g.districts).length > 1) {
        setLens(g.id);
        return;
      }
    }
    onToggle(r.district, r.focus);
  };
  const seg = (label: string, active: boolean, on: () => void, id: string) => (
    <Pressable key={id} testID={id} onPress={on} style={{ flex: 1, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: active ? "#e60000" : "#333", backgroundColor: active ? "#e60000" : "#111", alignItems: "center" }}>
      <T style={{ color: "#fff", fontWeight: "800", fontSize: 11, letterSpacing: 0.5 }}>{label}</T>
    </Pressable>
  );
  return (
    <View style={{ width: "100%", alignItems: "center", gap: 10 }}>
      <View style={{ flexDirection: "row", gap: 8, width: "100%", maxWidth: 360 }}>
        {seg("UOMO", sex === "M", () => setSex("M"), "anatomy-sex-m")}
        {seg("DONNA", sex === "F", () => setSex("F"), "anatomy-sex-f")}
        {seg("FRONTE", view === "front", () => setView("front"), "anatomy-view-front")}
        {seg("RETRO", view === "back", () => setView("back"), "anatomy-view-back")}
      </View>
      <View style={{ backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#222", paddingVertical: 10, alignItems: "center", width: "100%", maxWidth: 360 }}>
        <AnatomyFigure sex={sex} view={view} selected={selected} height={height} onPressRegion={press} />
      </View>
      <T muted style={{ fontSize: 12, textAlign: "center", minHeight: 18 }}>
        {last ? `${last.name} → ${last.district}${selected.includes(last.district) ? " (selezionato)" : ""}` : "Tocca un muscolo: dove serve si apre la lente d'ingrandimento"}
      </T>
      <T muted style={{ fontSize: 10, opacity: 0.5 }}>mappa v27 · {Object.values(ANATOMY).reduce((n, f) => n + f.regions.length, 0)} zone</T>
      <AnatomyLens visible={!!lens} onClose={() => setLens(null)} sex={sex} view={view} groupId={lens || ""} selected={selected} single={single}
        onChoose={(d, fo) => onToggle(d, fo)} />
    </View>
  );
}
