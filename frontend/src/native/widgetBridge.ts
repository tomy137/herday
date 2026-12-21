import { Capacitor, registerPlugin } from '@capacitor/core';

interface WidgetBridgePlugin {
  setPhaseData(data: WidgetPhasePayload): Promise<{ ok: boolean }>;
  clearPhaseData(): Promise<{ ok: boolean }>;
}

export interface WidgetPhasePayload {
  phase: string;
  phaseLabel: string;
  dayInCycle: number;
  cycleLength: number;
  nextPeriodIn: number | null;
  phaseEndsIn: number | null;
  /** Period length of this cycle, for the dial and the chart. */
  periodDuration: number;
  tipTitle: string;
  tipBody: string;
  systemState: string;
  // V2 posture widget fields
  posture: string[];
  range: string;
  phaseSpan: number;
  phaseDayIdx: number;
  echoHelpful: string | null;
  // Dial widget fields (zone = Nuit / Aube / Jour / Crépuscule)
  zone: string;
  zoneLabel: string;
  zoneEndsIn: number | null;
  /** « Elle a besoin que tu sois » with the partner’s nickname / pronoun. */
  postureLabel: string;
  /** Medical name of the phase (« phase lutéale »), from the sub-phase. */
  medicalLabel: string;
}

/** Hormonal contraception: no phase to show. « none » gives the widgets a neutral text. */
export const NO_PHASE_PAYLOAD: WidgetPhasePayload = {
  phase: 'none', phaseLabel: '', dayInCycle: 0, cycleLength: 0, nextPeriodIn: null, phaseEndsIn: null,
  periodDuration: 0, tipTitle: '', tipBody: '', systemState: 'unknown', posture: [], range: '',
  phaseSpan: 1, phaseDayIdx: 1, echoHelpful: null, zone: '', zoneLabel: '', zoneEndsIn: null,
  postureLabel: '', medicalLabel: '',
};

const WidgetBridge = registerPlugin<WidgetBridgePlugin>('WidgetBridge');

/** Home-screen widgets exist on iOS (WidgetKit) and Android (app.herdays.widget). */
const hasWidget = () => ['ios', 'android'].includes(Capacitor.getPlatform());

export async function syncPhaseToWidget(payload: WidgetPhasePayload): Promise<{ ok: boolean; error?: string }> {
  if (!hasWidget()) return { ok: true };
  try {
    await WidgetBridge.setPhaseData(payload);
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('WidgetBridge.setPhaseData failed', msg);
    return { ok: false, error: msg };
  }
}

export async function clearWidget(): Promise<void> {
  if (!hasWidget()) return;
  try {
    await WidgetBridge.clearPhaseData();
  } catch (err) {
    console.warn('WidgetBridge.clearPhaseData failed', err);
  }
}
