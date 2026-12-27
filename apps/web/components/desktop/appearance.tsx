import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { downloadFile } from "@/lib/client/files";
import { entries } from "@/lib/client/storage";
import { profileSchema } from "./profile";
import { useDesktop } from "./state";

const look = profileSchema.pick({
  theme: true,
  widgets: true,
  largeWidgets: true,
  motion: true,
  compact: true,
  glass: true,
  tint: true,
});
const theme = z.object({ format: z.literal("hutian-theme/1"), appearance: look });
function usePhotos(active: boolean) {
  const {
    data: { viewer },
  } = useDesktop();
  return useQuery({
    queryKey: ["files", viewer.id, "photos"],
    enabled: active,
    queryFn: async () =>
      (await entries(viewer.id)).filter(
        (r) =>
          !r.deleted &&
          !r.folder &&
          ["image/jpeg", "image/png", "image/webp"].includes(r.file.type),
      ),
  });
}
export function Wallpaper({ now }: { now: Date }) {
  const { profile } = useDesktop();
  const chosen = profile.scenery[profile.current];
  const auto = profile.interval !== "off";
  const photos = usePhotos(!!chosen || auto).data ?? [];
  const ref = useRef<HTMLDivElement>(null);
  const picture = auto
    ? photos[
        Math.floor(now.getTime() / (profile.interval === "day" ? 86400000 : 3600000)) %
          photos.length
      ]
    : photos.find((p) => p.id === chosen);
  useEffect(() => {
    const el = ref.current;
    if (!picture || !el) return;
    const url = URL.createObjectURL(picture.file);
    el.style.backgroundImage = `url("${url}")`;
    return () => {
      el.style.backgroundImage = "";
      URL.revokeObjectURL(url);
    };
  }, [picture]);
  return (
    <div
      className="pointer-events-none absolute inset-0 -z-[15] bg-cover bg-center"
      data-scenery={profile.tint}
      ref={ref}
    />
  );
}
export function Appearance() {
  const { profile, update, confirm, notify } = useDesktop();
  const photos = usePhotos(true).data ?? [];
  return (
    <section className="my-5 space-y-3 text-sm">
      <div className="grid gap-3 @md:grid-cols-2">
        <label>
          背景色调
          <select
            className="entry-field"
            value={profile.tint}
            onChange={(e) =>
              update({
                tint: look.shape.tint.parse(e.target.value),
                interval: "off",
                scenery: profile.scenery.map((s, i) => (i === profile.current ? "" : s)),
              })
            }
          >
            <option value="default">使用壁纸</option>
            <option value="sky">远山蓝</option>
            <option value="forest">苍松绿</option>
            <option value="sunset">暮霞紫</option>
          </select>
        </label>
        <label>
          收纳图片轮换
          <select
            className="entry-field"
            value={profile.interval}
            onChange={(e) =>
              update({ interval: profileSchema.shape.interval.parse(e.target.value) })
            }
          >
            <option value="off">关闭</option>
            <option value="hour">每小时</option>
            <option value="day">每天</option>
          </select>
        </label>
      </div>
      <label className="block">
        当前桌面的图片
        <select
          className="entry-field"
          value={profile.scenery[profile.current]}
          onChange={(e) =>
            update({
              interval: "off",
              scenery: profile.scenery.map((v, i) => (i === profile.current ? e.target.value : v)),
            })
          }
        >
          <option value="">跟随背景色调与壁纸</option>
          {photos.map((f) => (
            <option key={f.id} value={f.id}>
              {f.file.name}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-hint">
        先将 JPG、PNG 或 WebP 导入收纳。轮换开启后会显示所有活动图片，主题文件不包含图片和个人文字。
      </p>
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          onClick={() =>
            downloadFile(
              new File(
                [JSON.stringify({ format: "hutian-theme/1", appearance: look.parse(profile) })],
                "壶天.theme.json",
                { type: "application/json" },
              ),
            )
          }
        >
          导出主题
        </Button>
        <label className="cursor-pointer text-brand">
          导入主题
          <input
            type="file"
            accept=".json"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                if (f.size > 16000) throw Error();
                const { appearance } = theme.parse(JSON.parse(await f.text()));
                confirm({
                  title: "应用此主题？",
                  body: "将替换外观和组件布局，图片轮换保持关闭。",
                  label: "应用",
                  onAccept: () => update({ ...appearance, interval: "off" }),
                });
              } catch {
                notify("无法读取主题文件", undefined, true);
              }
            }}
          />
        </label>
      </div>
    </section>
  );
}
