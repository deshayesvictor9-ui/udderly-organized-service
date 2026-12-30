import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InviteNotifications } from "@/components/chat";
import { ChatProvider } from "@/lib/chat";

const compte = vi.hoisted(() => ({ role: "tech" }));

vi.mock("@tanstack/react-start", async (original) => ({
  ...(await original<typeof import("@tanstack/react-start")>()),
  useServerFn: () => vi.fn().mockResolvedValue({ disponible: false, ok: true }),
}));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<typeof import("@tanstack/react-router")>()), useNavigate: () => vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
// Le compte a déjà répondu à la toute première invitation, comme les techniciens en service.
vi.mock("@/lib/store", () => ({ useStore: () => ({ profil: { role: compte.role, concessionId: "c1", inviteNotificationsVue: true } }) }));

const ouvrir = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatProvider userId="u1">
        <InviteNotifications />
      </ChatProvider>
    </QueryClientProvider>,
  );
const fenetre = () => screen.queryByRole("dialog", { name: "Activer les notifications" });

describe("relance des notifications à l'ouverture", () => {
  beforeEach(() => {
    localStorage.clear();
    compte.role = "tech";
    vi.stubGlobal("Notification", { permission: "default", requestPermission: vi.fn().mockResolvedValue("default") });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("redemande une fois à un technicien non activé, même s'il avait déjà répondu", async () => {
    const premiere = ouvrir();
    await waitFor(() => expect(fenetre()).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Plus tard" }));
    expect(fenetre()).toBeNull();
    premiere.unmount();
    ouvrir();
    expect(fenetre()).toBeNull();
  });

  it("revient à l'ouverture suivante tant que l'activation n'a pas abouti", async () => {
    const premiere = ouvrir();
    await waitFor(() => expect(fenetre()).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Activer" }));
    await waitFor(() => expect(fenetre()).toBeNull());
    premiere.unmount();
    ouvrir();
    await waitFor(() => expect(fenetre()).not.toBeNull());
  });

  it("ne demande rien aux autres rôles", () => {
    compte.role = "secretaire";
    ouvrir();
    expect(fenetre()).toBeNull();
  });
});
