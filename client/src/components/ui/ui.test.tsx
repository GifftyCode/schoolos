import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button, Modal, TextField, Tabs, Alert, DataTable, StatusBadge } from "@/components/ui";
import { Providers } from "@/app/Providers";
import ComponentGallery from "@/pages/dev/ComponentGallery";
import { violations } from "@/test/axe";

describe("accessibility (axe)", () => {
  it("the full component gallery has no violations", async () => {
    render(
      <Providers>
        <ComponentGallery />
      </Providers>
    );
    expect(await violations()).toEqual([]);
  });

  it("an open modal has no violations and is labelled by its title", async () => {
    render(
      <Modal open onClose={() => {}} title="Record payment" description="Enter the amount.">
        <TextField label="Amount" />
      </Modal>
    );
    expect(screen.getByRole("dialog", { name: "Record payment" })).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });
});

describe("Button", () => {
  it("is disabled and busy while loading, and does not fire clicks", async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Save</Button>);
    const btn = screen.getByRole("button", { name: /save/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    await userEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("TextField", () => {
  it("links label, hint and error to the input", () => {
    const { rerender } = render(<TextField label="Email" hint="We never share it." />);
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAccessibleDescription("We never share it.");

    rerender(<TextField label="Email" hint="We never share it." error="Enter a valid email" />);
    expect(screen.getByLabelText("Email")).toBeInvalid();
    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription("Enter a valid email");
  });

  it("marks required fields", () => {
    render(<TextField label="Name" required />);
    expect(screen.getByLabelText(/name/i)).toBeRequired();
  });
});

describe("Modal", () => {
  it("closes on Escape and restores focus to the trigger", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Open</button>
          <Modal open={open} onClose={() => setOpen(false)} title="Hello">
            <p>Body</p>
          </Modal>
        </>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open" });
    await user.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe("Tabs", () => {
  it("supports arrow-key navigation", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Tabs
        active="a"
        onChange={onChange}
        tabs={[{ value: "a", label: "A" }, { value: "b", label: "B" }]}
      />
    );
    screen.getByRole("tab", { name: "A" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenCalledWith("b");
  });
});

describe("Alert / DataTable / StatusBadge", () => {
  it("Alert renders nothing without a message and uses role=alert for errors", () => {
    const { container, rerender } = render(<Alert>{""}</Alert>);
    expect(container).toBeEmptyDOMElement();
    rerender(<Alert type="error">Boom</Alert>);
    expect(screen.getByRole("alert")).toHaveTextContent("Boom");
  });

  it("DataTable shows rows, an empty state, and a loading state", () => {
    const columns = [{ key: "name", header: "Name" }];
    const { rerender } = render(<DataTable caption="People" columns={columns} rows={[{ _id: "1", name: "Ada" }]} />);
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(screen.getByText("Ada")).toBeInTheDocument();

    rerender(<DataTable caption="People" columns={columns} rows={[]} emptyMessage="No people" />);
    expect(screen.getByText("No people")).toBeInTheDocument();

    rerender(<DataTable caption="People" columns={columns} rows={[]} loading />);
    expect(screen.getByRole("table")).toHaveAttribute("aria-busy", "true");
  });

  it("StatusBadge humanises every underscore", () => {
    render(<StatusBadge status="documents_required_now" />);
    expect(screen.getByText("documents required now")).toBeInTheDocument();
  });
});
