import { HubProvider, useHub } from "./context";
import { Layout } from "./components/Layout";
import { AgentsPage } from "./pages/AgentsPage";
import { CardsPage } from "./pages/CardsPage";
import { ChannelsPage } from "./pages/ChannelsPage";
import { MonitorPage } from "./pages/MonitorPage";
import { RulesPage } from "./pages/RulesPage";
import { SecretsPage } from "./pages/SecretsPage";

export default function App() {
  return (
    <HubProvider>
      <Console />
    </HubProvider>
  );
}

function Console() {
  const { connectionRevision } = useHub();
  return (
    <Layout>
      <ActivePage key={connectionRevision} />
    </Layout>
  );
}

function ActivePage() {
  const { page } = useHub();
  return (
    <>
      <div hidden={page !== "monitor"}>
        <MonitorPage />
      </div>
      <div hidden={page !== "cards"}>
        <CardsPage />
      </div>
      <div hidden={page !== "rules"}>
        <RulesPage />
      </div>
      <div hidden={page !== "agents"}>
        <AgentsPage />
      </div>
      <div hidden={page !== "channels"}>
        <ChannelsPage />
      </div>
      <div hidden={page !== "secrets"}>
        <SecretsPage />
      </div>
    </>
  );
}
