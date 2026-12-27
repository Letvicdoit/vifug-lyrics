import { Route, Switch } from "wouter";
import Index from "./pages/index";
import ProjectorPage from "./pages/projector";
import StreamPage from "./pages/stream";
import BroadcastPage from "./pages/broadcast";
import PortraitPage from "./pages/portrait";
import StagePage from "./pages/stage";
import RemotePage from "./pages/remote";
import CastPage from "./pages/cast";
import MultiviewPage from "./pages/multiview";
import StudioPage from "./pages/studio";
import VLyricsPage from "./pages/vlyrics";
import VlumePage from "./pages/vlume";
import AddonsPage from "./components/addons-page";
import { useStudioSync } from "./lib/studio";
import { EntitlementGate } from "./components/entitlement-gate";
import { Provider } from "./components/provider";
import { CustomFontFaces } from "./hooks/use-fonts";
import { AgentFeedback } from "@runablehq/website-runtime";
import { useTabletDisplay } from "./hooks/use-tablet-display";
import { LanguageSync } from "./components/language-sync";
import { AddonsSync } from "./components/addon-settings";

function App() {
  useTabletDisplay();
  return (
    <Provider>
      {/* The operator's own fonts, registered on every surface that draws words. */}
      <CustomFontFaces />
      <StudioSync />
      <LanguageSync />
      <AddonsSync />
      <Switch>
        <Route path="/" component={Index} />
        <Route path="/projector" component={ProjectorPage} />
        <Route path="/stream" component={StreamPage} />
        <Route path="/broadcast" component={BroadcastPage} />
        <Route path="/portrait" component={PortraitPage} />
        <Route path="/stage" component={StagePage} />
        <Route path="/remote" component={RemotePage} />
        <Route path="/cast" component={CastPage} />
        <Route path="/multiview" component={MultiviewPage} />
        <Route path="/studio" component={StudioPage} />
        {/* The add-on apps (see lib/addons.ts). VTheme is Studio under its app name. */}
        <Route path="/vtheme" component={StudioPage} />
        <Route path="/vlyrics" component={VLyricsPage} />
        <Route path="/vlume" component={VlumePage} />
        <Route path="/addons" component={AddonsPage} />
      </Switch>
      {/* Off unless the owner switches the subscription policy on; operator screen only. */}
      <EntitlementGate />
      {/* Do not remove - off by default, activated by parent iframe via postMessage */}
      {import.meta.env.DEV && <AgentFeedback />}
    </Provider>
  );
}

/** Inside Provider, where the query client is. */
function StudioSync() {
  useStudioSync();
  return null;
}

export default App;
