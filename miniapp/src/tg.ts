export interface TgWebApp {
  initData: string;
  platform: string;
  version: string;
  ready(): void;
  expand(): void;
  close(): void;
  openLink(url: string, options?: { try_instant_view?: boolean }): void;
}
declare global { interface Window { Telegram?: { WebApp?: TgWebApp } } }

/** Undefined when the page is opened outside Telegram. */
export const tg = () => window.Telegram?.WebApp;
export const inTelegram = () => !!tg()?.initData;
