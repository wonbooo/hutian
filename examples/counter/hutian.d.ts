interface HutianSDK {
  readonly version: 1;
  get(key: string): Promise<string | null>;
  set(key: string, value: string | null): Promise<boolean>;
  notify(message: string): Promise<boolean>;
  send(target: "flows" | "devtoys" | "freellm", text: string): Promise<boolean>;
}
interface Window {
  readonly hutian?: HutianSDK;
}
