import { render, screen, fireEvent } from "@testing-library/react";
import App from "../App";

describe("ContextAI Frontend", () => {
  it("renders landing page with Living Intelligence branding and CTAs", () => {
    render(<App />);
    expect(screen.getAllByText(/ContextAI/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Your knowledge\./i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /Try as Guest/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /Create Account/i }).length).toBeGreaterThan(0);
  });

  it("switches interactive product preview tabs", () => {
    render(<App />);
    const askTab = screen.getByRole("tab", { name: /2\. Ask Naturally/i });
    fireEvent.click(askTab);
    expect(screen.getByText(/Understand intent, follow-ups, and calculations/i)).toBeInTheDocument();
  });

  it("toggles reduce decorative motion preference", () => {
    render(<App />);
    const btn = screen.getByRole("button", { name: /Reduce decorative motion/i });
    fireEvent.click(btn);
    expect(screen.getByRole("button", { name: /Enable animations/i })).toBeInTheDocument();
  });
});
