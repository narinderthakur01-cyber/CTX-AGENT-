import { render, screen, fireEvent } from "@testing-library/react";
import App from "../App";

describe("ContextAI Frontend", () => {
  it("renders landing page with Living Intelligence branding and CTAs", () => {
    render(<App />);
    expect(screen.getAllByText(/ContextAI/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Your knowledge\. Connected\./i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /Try as Guest/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /Create Account/i }).length).toBeGreaterThan(0);
  });

  it("switches interactive product preview tabs", () => {
    render(<App />);
    const askTab = screen.getByRole("button", { name: /2\. Ask Naturally/i });
    fireEvent.click(askTab);
    expect(screen.getByText(/Understand intent, follow-ups, and calculations/i)).toBeInTheDocument();
  });
});
