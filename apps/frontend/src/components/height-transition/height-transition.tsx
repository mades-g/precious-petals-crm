import { Component, createRef, type ReactNode } from "react";

type Props = {
  layoutKey: string | number;
  fadeKey?: string;
  className?: string;
  contentClassName?: string;
  cancelOnFocus?: boolean;
  children: ReactNode;
};

export default class HeightTransition extends Component<Props> {
  private readonly container = createRef<HTMLDivElement>();
  private readonly content = createRef<HTMLDivElement>();
  private transition?: { animation: Animation; targetHeight: number };

  getSnapshotBeforeUpdate(previous: Props) {
    const container = this.container.current;
    if (
      (previous.layoutKey === this.props.layoutKey && previous.fadeKey === this.props.fadeKey) ||
      !container?.animate ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) return null;

    return container.getBoundingClientRect().height;
  }

  componentDidUpdate(previous: Props, _state: unknown, fromHeight: number | null) {
    const container = this.container.current;
    const content = this.content.current;
    const fade = previous.fadeKey !== this.props.fadeKey;
    if (fromHeight === null || !container || !content) {
      if (fade || previous.layoutKey !== this.props.layoutKey) this.stopAnimation();
      return;
    }

    const toHeight = content.getBoundingClientRect().height;
    if (!fade && this.transition?.targetHeight === toHeight &&
        this.transition.animation.playState === "running") return;

    this.stopAnimation();
    if (!fade && fromHeight === toHeight) return;

    const animation = container.animate(
      [
        { height: `${fromHeight}px`, opacity: fade ? 0.9 : 1 },
        { height: `${toHeight}px`, opacity: 1 },
      ],
      { duration: 220, easing: "cubic-bezier(.2, .75, .3, 1)" },
    );
    this.transition = { animation, targetHeight: toHeight };
  }

  componentWillUnmount() {
    this.stopAnimation();
  }

  private stopAnimation = () => {
    this.transition?.animation.cancel();
    this.transition = undefined;
  };

  render() {
    return (
      <div
        ref={this.container}
        className={this.props.className}
        onFocusCapture={this.props.cancelOnFocus ? this.stopAnimation : undefined}
      >
        <div ref={this.content} className={this.props.contentClassName}>{this.props.children}</div>
      </div>
    );
  }
}
