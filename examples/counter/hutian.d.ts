interface HutianSDK {
  readonly version: 2;
  readonly command: string;
  register(label: string): Promise<boolean>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string | null): Promise<boolean>;
  notify(message: string): Promise<boolean>;
  send(target: "flows" | "devtoys" | "freellm", text: string): Promise<boolean>;
}
interface Window {
  readonly hutian?: HutianSDK;
}
