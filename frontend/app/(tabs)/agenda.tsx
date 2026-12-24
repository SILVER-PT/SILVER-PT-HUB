import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text } from "@/src/tr-text";
import { useRouter } from "expo-router";
import Ionicons from "@/src/icons";
import { useAuth } from "@/src/auth";
import { api, fmtDate, today, useFetch } from "@/src/api";
import { Btn, Card, Chip, ChipRow, Empty, ErrorText, Field, H, Loading, Screen, Sheet, T } from "@/src/ui";
import { makeStyles, useTheme } from "@/src/theme";
import { DatePicker, TimePicker } from "@/src/calendar";
import { CalendarLinkSheet } from "@/src/calendar-link";
import { AppointmentForm } from "@/src/appointment-form";

export const STATUS: Record<string, string> = { requested: "Richiesto", confirmed: "Confermato", cancelled: "Annullato", done: "Completato" };
const KINDS: [string, number][] = [["Allenamento", 60], ["Visita", 60], ["Controllo", 30], ["Check misure", 30], ["Videocall", 30], ["Consulenza", 45]];
const MONTHS = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** Serve un'azione: da confermare (richiesto) o da completare (confermato e già passato). */
export const needsAction = (a: any) => a.status === "requested" || (a.status === "confirmed" && new Date(a.start).getTime() < Date.now());
const jitsi = () => `https://meet.jit.si/SilverPT-${Math.random().toString(36).slice(2, 10)}`;

function MonthCalendar({ events, value, onChange, trained = {} }: { events: any[]; value: string; onChange: (d: string) => void; trained?: Record<string, number> }) {
  const s = useStyles();
  const { colors } = useTheme();
  const init = new Date(value + "T12:00:00");
  const [y, setY] = useState(init.getFullYear());
  const [m, setM] = useState(init.getMonth());
  const first = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const byDay: Record<string, number> = {};
  const actionDay: Record<string, boolean> = {};
  events.forEach((e) => { if (e.status !== "cancelled") { const k = localDay(e.start); byDay[k] = (byDay[k] || 0) + 1; if (needsAction(e)) actionDay[k] = true; } });
  const shift = (d: number) => { const nm = m + d; setY(y + Math.floor(nm / 12)); setM(((nm % 12) + 12) % 12); };
  return (
    <View style={s.wrap} testID="agenda-calendar">
      <View style={s.head}>
        <Pressable testID="cal-prev" onPress={() => shift(-1)} style={s.nav}><Ionicons name="chevron-back" size={20} color={colors.onSurface} /></Pressable>
        <Text style={s.month}>{MONTHS[m]} {y}</Text>
        <Pressable testID="cal-next" onPress={() => shift(1)} style={s.nav}><Ionicons name="chevron-forward" size={20} color={colors.onSurface} /></Pressable>
      </View>
      <View style={{ flexDirection: "row" }}>{["L", "M", "M", "G", "V", "S", "D"].map((w, i) => <Text key={i} style={s.wd}>{w}</Text>)}</View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {cells.map((d, i) => {
          const key = d ? `${y}-${pad(m + 1)}-${pad(d)}` : `e${i}`;
          const sel = key === value;
          const n = d ? byDay[key] : 0;
          return (
            <Pressable key={key} testID={d ? `cal-day-${key}` : undefined} disabled={!d} onPress={() => d && onChange(key)} style={s.cell}>
              {d ? (
                <View style={[s.day, key === today() && s.today, !!(d && trained[key]) && { borderWidth: 2.5, borderColor: colors.success }, sel && s.sel, !!(d && trained[key]) && sel && { borderColor: colors.success }]}>
                  <Text style={[s.dayText, sel && { color: colors.onBrandPrimary }]}>{d}</Text>
                  {n ? <View style={[s.dot, actionDay[key] && { backgroundColor: colors.onSurface, width: 8, height: 8, borderRadius: 4 }, sel && { backgroundColor: colors.onBrandPrimary }]} /> : null}
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function Agenda() {
  const { user } = useAuth();
  const staff = user?.role !== "client";
  const router = useRouter();
  const { colors } = useTheme();
  const { data, loading, reload } = useFetch<any[]>("/appointments");
  const [open, setOpen] = useState(false);
  const [gcal, setGcal] = useState(false);
  const [day, setDay] = useState(today());
  // giorni in cui ti sei allenato (allenamenti completati): cerchio attorno al numero
  const mine = useFetch<any[]>(user?.id ? `/sessions?client_id=${user.id}` : null);
  const doneSessions = (mine.data || []).filter((x) => x.status === "completed");
  const trained: Record<string, number> = {};
  doneSessions.forEach((x) => { const k = localDay(x.started_at || x.finished_at); trained[k] = (trained[k] || 0) + 1; });
  const trainedToday = doneSessions.filter((x) => localDay(x.started_at || x.finished_at) === day);
  const now = new Date().toISOString();
  const upcoming = (data || []).filter((a) => a.start >= now.slice(0, 16) && a.status !== "cancelled").sort((a, b) => a.start.localeCompare(b.start));
  const ofDay = (data || []).filter((a) => localDay(a.start) === day).sort((a, b) => a.start.localeCompare(b.start));

  const row = (a: any) => (
    <Card key={a.id} testID={`appointment-card-${a.id}`} onPress={() => router.push(`/appointment/${a.id}`)} style={[{ flexDirection: "row", gap: 12, alignItems: "center" }, needsAction(a) && { borderColor: colors.onSurface, borderWidth: 2 }]}>
      <View style={{ width: 4, alignSelf: "stretch", borderRadius: 2, backgroundColor: needsAction(a) ? colors.onSurface : a.status === "confirmed" ? colors.brandPrimary : colors.muted }} />
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: "800" }}>{a.title}{staff && a.client_name ? ` · ${a.client_name}` : ""}</T>
        <T muted style={{ fontSize: 13 }}>{fmtDate(a.start, true)} · {a.duration_min} min{a.location ? ` · ${a.location}` : ""}</T>
      </View>
      {a.video_link ? <Ionicons name="videocam" size={18} color={colors.brandPrimary} /> : null}
      <T style={{ fontSize: 12, fontWeight: "900", color: needsAction(a) ? colors.onSurface : colors.silver }}>{needsAction(a) ? (a.status === "requested" ? "Da confermare" : "Da completare") : STATUS[a.status]}</T>
    </Card>
  );

  return (
    <Screen title="Agenda" tab right={<Btn testID="new-appointment-button" small icon="add" title={staff ? "Nuovo" : "Richiedi"} onPress={() => setOpen(true)} />}>
      {loading && !data ? <Loading /> : null}
      <Btn testID="gcal-open" small variant="dark" icon="logo-google" title="Collega a Google Calendar" onPress={() => setGcal(true)} />
      <CalendarLinkSheet visible={gcal} onClose={() => setGcal(false)} />
      <H>{`Prossimi (${upcoming.length})`}</H>
      {data && upcoming.length === 0 ? <Empty icon="calendar-outline" text="Nessun appuntamento in programma." /> : null}
      {upcoming.length ? (
        <View style={{ maxHeight: 280, borderRadius: 16, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
          <ScrollView testID="upcoming-list" nestedScrollEnabled contentContainerStyle={{ padding: 8, gap: 8 }}>{upcoming.map(row)}</ScrollView>
        </View>
      ) : null}
      <MonthCalendar events={data || []} value={day} onChange={setDay} trained={trained} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2.5, borderColor: colors.success }} />
        <T muted style={{ fontSize: 12 }}>Giorno in cui ti sei allenato ({Object.keys(trained).length} in totale)</T>
      </View>
      <H>{fmtDate(day)}</H>
      {trainedToday.map((x) => (
        <Card key={x.id} testID={`trained-${x.id}`} onPress={() => router.push(`/session/${x.id}`)} style={{ flexDirection: "row", gap: 12, alignItems: "center", borderColor: colors.success }}>
          <Ionicons name="barbell" size={20} color={colors.success} />
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: "800" }}>Allenamento completato</T>
            <T muted style={{ fontSize: 13 }}>{x.day_name || "Allenamento"}</T>
          </View>
        </Card>
      ))}
      {ofDay.length === 0 && trainedToday.length === 0 ? <T muted>Nessun evento in questo giorno.</T> : ofDay.map(row)}

      <AppointmentForm visible={open} onClose={() => setOpen(false)} defaultDay={day} onSaved={reload} />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { backgroundColor: c.panel, borderRadius: 16, borderWidth: 1, borderColor: c.brandPrimary, padding: 8 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  nav: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  month: { color: c.onSurface, fontWeight: "900", fontSize: 16, textTransform: "uppercase", letterSpacing: 1 },
  wd: { width: "14.28%", textAlign: "center", color: c.muted, fontSize: 12, fontWeight: "800", paddingVertical: 4 },
  cell: { width: "14.28%", height: 48, alignItems: "center", justifyContent: "center" },
  day: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  today: { borderWidth: 1, borderColor: c.silver },
  sel: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  dayText: { color: c.onSurface, fontWeight: "700" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.brandPrimary, marginTop: 2 },
}));
