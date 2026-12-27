import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import * as api from "../app/lib/api";
import Contact from "../app/pages/Contact";

const createBookingMock = jest.spyOn(api, "createBooking");
const fetchPackagesMock = jest.spyOn(api, "fetchPublicPackages");
const fetchSettingsMock = jest.spyOn(api, "fetchPublicSettings");

function renderContact() {
  const router = createMemoryRouter([{ path: "/", Component: Contact }], {
    initialEntries: ["/"]
  });
  render(<RouterProvider router={router} />);
}

function fillForm(start = "2099-01-01T10:00", end = "2099-01-01T12:00") {
  fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: "Test User" } });
  fireEvent.change(screen.getByLabelText(/Phone Number/i), { target: { value: "09170000000" } });
  fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: "test@example.com" } });
  fireEvent.change(screen.getByLabelText(/Event Type/i), { target: { value: "wedding" } });
  fireEvent.change(screen.getByLabelText(/Event Date & Time \(Asia\/Manila\)/i), {
    target: { value: start }
  });
  fireEvent.change(screen.getByLabelText(/End Date & Time \(Asia\/Manila\)/i), {
    target: { value: end }
  });
  fireEvent.change(screen.getByLabelText(/Number of Guests/i), { target: { value: "50" } });
}

beforeEach(() => {
  fetchPackagesMock.mockResolvedValue({ count: 0, next: null, previous: null, results: [] });
  fetchSettingsMock.mockResolvedValue([]);
  createBookingMock.mockResolvedValue({ id: "booking-1" });
});

afterEach(() => {
  jest.clearAllMocks();
});

test("booking form renders labeled inputs", () => {
  renderContact();

  expect(screen.getByLabelText(/Full Name/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/Phone Number/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/Event Date & Time/i)).toBeInTheDocument();
});

test("past start date and end-before-start show inline validation without submitting", async () => {
  renderContact();
  fillForm("2020-01-01T10:00", "2020-01-01T12:00");
  fireEvent.submit(screen.getByRole("button", { name: /Submit Booking Request/i }).closest("form")!);

  expect(await screen.findByText("Start date must be in the future")).toBeInTheDocument();
  expect(createBookingMock).not.toHaveBeenCalled();

  cleanup();
  renderContact();
  fillForm("2099-01-01T12:00", "2099-01-01T10:00");
  fireEvent.submit(screen.getByRole("button", { name: /Submit Booking Request/i }).closest("form")!);

  expect(await screen.findByText("End date must be after start date")).toBeInTheDocument();
  expect(createBookingMock).not.toHaveBeenCalled();
});

test("a booking conflict opens the Time Conflict dialog with alternatives", async () => {
  createBookingMock.mockRejectedValueOnce(
    new api.ApiError(
      409,
      {
        error: {
          conflictingBookings: [
            {
              id: "conflict-1",
              event_date_start: "2099-01-01T02:00:00.000Z",
              event_date_end: "2099-01-01T04:00:00.000Z"
            }
          ],
          suggested_alternatives: [
            {
              event_date_start: "2099-01-02T02:00:00.000Z",
              event_date_end: "2099-01-02T04:00:00.000Z"
            }
          ]
        }
      },
      "Conflict"
    )
  );
  renderContact();
  fillForm();
  fireEvent.submit(screen.getByRole("button", { name: /Submit Booking Request/i }).closest("form")!);

  expect(await screen.findByText("Time Conflict")).toBeInTheDocument();
  expect(screen.getByText("Conflicting bookings")).toBeInTheDocument();
  expect(screen.getByText("Suggested alternatives")).toBeInTheDocument();
});

test("a rate limit response disables submission with the retry countdown", async () => {
  createBookingMock.mockRejectedValueOnce(
    new api.ApiError(429, { retryAfter: 15 }, "Too many requests")
  );
  renderContact();
  fillForm();
  fireEvent.submit(screen.getByRole("button", { name: /Submit Booking Request/i }).closest("form")!);

  const retryButton = await screen.findByRole("button", { name: "Try again in 15s" });
  expect(retryButton).toBeDisabled();
});
