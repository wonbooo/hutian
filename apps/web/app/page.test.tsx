import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { desktopKey } from "@/lib/client/api";
import type { DesktopState } from "@/lib/market";
import HomePage from "./page";

test("首页展示壶天和三种应用接入入口", () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  client.setQueryData<DesktopState>(desktopKey, {
    viewer: { id: "guest", guest: true, name: "访客", canRunNode: false, canPublish: false },
    apps: [],
    revision: 0,
    wallpaper: "moon",
  });
  render(
    <QueryClientProvider client={client}>
      <HomePage />
    </QueryClientProvider>,
  );
  expect(screen.getByRole("heading", { name: "壶天" })).toBeInTheDocument();
  const desktop = screen.getByRole("navigation", { name: "桌面应用" });
  expect(within(desktop).getByRole("button", { name: "坊市" })).toBeInTheDocument();
  fireEvent.click(within(desktop).getByRole("button", { name: "添加应用" }));
  const modal = screen.getByRole("dialog", { name: "添加应用" });
  expect(within(modal).getByText("注册服务")).toBeInTheDocument();
  expect(within(modal).getByText("上架软件")).toBeInTheDocument();
  expect(within(modal).getByText("Node.js 应用")).toBeInTheDocument();
});
