import { Component, type ReactNode } from "react";

/** Last line of defence on stage: never show a blank white screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("[qonaq] UI error:", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-3 bg-sand-50 p-6 text-center">
        <div className="text-4xl">🏔️</div>
        <div className="font-display text-lg font-bold text-stone-800">Что-то пошло не так</div>
        <button onClick={() => location.reload()} className="rounded-xl bg-steppe-700 px-4 py-2 font-semibold text-white">
          Обновить
        </button>
      </div>
    );
  }
}
