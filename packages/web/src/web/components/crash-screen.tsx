import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * Something to read when the app fails to draw.
 *
 * React unmounts the whole tree when a render throws, so without this a
 * single bad component is a blank window: no message, no error, nothing for
 * the person to report and nowhere for them to go. "I installed it and the
 * screen was empty" is a bug report nobody can act on, including the person
 * who wrote the bug.
 *
 * So the failure becomes a page. It says what broke, offers the text to send
 * on, and - the part that matters mid-service - offers a reload, because the
 * usual cause is one screen's state and the app comes straight back.
 */
type Props = { children: ReactNode };
type State = { error: Error | null; info: string };

export class CrashScreen extends Component<Props, State> {
  state: State = { error: null, info: "" };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Kept on the instance as well as logged: the console is gone the moment
    // the person closes the window, and this text is what they can send.
    this.setState({ info: info.componentStack ?? "" });
    // eslint-disable-next-line no-console
    console.error("Vifug crashed while rendering:", error, info.componentStack);
  }

  private report(): string {
    const { error, info } = this.state;
    return [
      `Vifug crashed while rendering`,
      `when: ${new Date().toISOString()}`,
      `where: ${typeof window !== "undefined" ? window.location.hash || "#/" : "(no window)"}`,
      `agent: ${typeof navigator !== "undefined" ? navigator.userAgent : "(none)"}`,
      ``,
      error?.stack || `${error?.name ?? "Error"}: ${error?.message ?? "(no message)"}`,
      info ? `\ncomponents:${info}` : "",
    ].join("\n");
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="fixed inset-0 overflow-y-auto bg-[#0b0e14] p-6 text-white">
        <div className="mx-auto max-w-2xl py-10">
          <h1 className="text-2xl font-bold">Vifug could not draw this screen</h1>
          <p className="mt-3 text-sm leading-relaxed text-white/70">
            Something went wrong while putting the page together, so it stopped rather than show
            you half of it. Nothing in your library has been changed, and anything already on the
            projector is still there.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            <button
              onClick={() => window.location.reload()}
              className="rounded-md bg-[#a3e635] px-4 py-2 text-sm font-semibold text-black"
            >
              Reload Vifug
            </button>
            <button
              onClick={() => {
                window.location.hash = "#/";
                window.location.reload();
              }}
              className="rounded-md border border-white/20 px-4 py-2 text-sm font-semibold text-white"
            >
              Back to the operator screen
            </button>
            <button
              onClick={() => void navigator.clipboard?.writeText(this.report()).catch(() => {})}
              className="rounded-md border border-white/20 px-4 py-2 text-sm font-semibold text-white"
            >
              Copy the details
            </button>
          </div>

          <p className="mt-5 text-sm text-white/70">
            If it keeps happening, send the text below to{" "}
            <span className="font-semibold text-white">support@vifug.com</span>. On the desktop app
            there is also a <span className="font-mono text-[13px]">startup.log</span> next to your
            Vifug data folder, which is worth attaching.
          </p>

          <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-md border border-white/15 bg-black/50 p-3 text-[12px] leading-relaxed text-white/80">
            {this.report()}
          </pre>
        </div>
      </div>
    );
  }
}
