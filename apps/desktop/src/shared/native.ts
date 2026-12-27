export type LocalProfile = { name: string; url: string; models: string };
export interface NativeDesktop {
  detach(id: string): Promise<void>;
  stats(): Promise<{
    cpu: number;
    ram: number;
    processes: number;
    memory: number;
    platform: string;
    version: string;
    update: string;
  }>;
  configuration(): Promise<{ providers: LocalProfile[]; active: string; image: string }>;
  provider(
    profile: LocalProfile,
    key: string,
    operation: "save" | "remove" | "test" | "activate",
  ): Promise<string>;
  engine(enable: boolean): Promise<string>;
  updates(): Promise<void>;
}
