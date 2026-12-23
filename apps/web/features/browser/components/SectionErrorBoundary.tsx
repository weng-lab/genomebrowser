import { Component, type ReactNode } from "react";
import { StatusMessage } from "../../../shared/ui/StatusMessage";

/**
 * Keeps an error in one section of a feature's details to that section, showing `message` in its
 * place so the rest of the details stay. Key it by the feature so selecting another tries again.
 */
export class SectionErrorBoundary extends Component<
  { message: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (
      <StatusMessage tone="error" message={this.props.message} />
    ) : (
      this.props.children
    );
  }
}
