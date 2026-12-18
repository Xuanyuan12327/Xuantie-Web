/**
 * DesktopBridge：平台级服务汇聚与 Electron / Steamworks IPC 安全桥接（M4-02 + M4-04）。
 * - 统一组装 DemoGate、SteamworksClient、CloudMirror 与原子存盘桥；
 * - Steam Deck 焦点输入自动唤起原生软键盘 `showGamepadTextInput`。
 */
import type { StorageService } from '../io/Storage';
import { createDemoGate, type DemoGate } from '../platform/DemoConfig';
import { SteamworksClient, type DesktopSteamApi } from '../platform/SteamworksClient';

export interface DesktopBridgeApi {
  isDesktop?: boolean;
  toggleFullscreen?: () => Promise<boolean>;
  setBorderless?: (enabled: boolean) => Promise<boolean>;
  setFpsCap?: (fps: number) => Promise<number>;
  atomicSaveProfile?: (json: string) => Promise<boolean>;
  readProfile?: () => Promise<string | null>;
  steam?: DesktopSteamApi;
}

export interface PlatformServices {
  demoGate: DemoGate;
  steam: SteamworksClient;
  desktop: DesktopBridgeApi | undefined;
  showTextInputIfDeck: (description: string, existingText: string) => Promise<string | null>;
}

export function createPlatformServices(storage: StorageService): PlatformServices {
  const demoGate = createDemoGate(
    import.meta.env.VITE_DEMO_BUILD === 'true' || new URLSearchParams(window.location.search).get('demo') === '1',
  );
  const desktop = (window as unknown as { xuantieDesktop?: DesktopBridgeApi }).xuantieDesktop;
  const steam = new SteamworksClient(desktop?.steam);
  steam.attachStorageCloudMirror(storage);

  let deckKeyboardPending = false;
  const showTextInputIfDeck = async (description: string, existingText: string): Promise<string | null> => {
    const api = desktop?.steam;
    if (!api?.showGamepadTextInput || !api?.isSteamRunningOnSteamDeck) return null;
    try {
      const onDeck = await api.isSteamRunningOnSteamDeck();
      if (!onDeck) return null;
      const res = await api.showGamepadTextInput(description, existingText);
      return res.submitted && typeof res.text === 'string' ? res.text : null;
    } catch {
      return null;
    }
  };

  if (typeof document !== 'undefined' && desktop?.steam?.showGamepadTextInput) {
    document.addEventListener('focusin', (e) => {
      const el = e.target as HTMLInputElement | HTMLTextAreaElement | null;
      if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;
      if ((el as HTMLInputElement).type === 'range' || (el as HTMLInputElement).type === 'checkbox') return;
      if (deckKeyboardPending) return;
      deckKeyboardPending = true;
      const desc = el.getAttribute('placeholder') || el.getAttribute('aria-label') || 'Input';
      void showTextInputIfDeck(desc, el.value).then((text) => {
        deckKeyboardPending = false;
        if (text !== null && el.value !== text) {
          el.value = text;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
    });
  }

  return { demoGate, steam, desktop, showTextInputIfDeck };
}
