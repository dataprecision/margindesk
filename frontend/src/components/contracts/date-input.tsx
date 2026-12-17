"use client";

import { useState, type InputHTMLAttributes } from "react";
import { DATE_MAX, DATE_MIN, dateProblem } from "@/lib/contracts/status";

/**
 * A date field that marks itself in red and says why when the date cannot be
 * right. The check waits until the person leaves the field, because a year
 * being typed passes through 0002, 0020 and 0201 on its way to 2019.
 */
export default function DateInput({ className = "", value, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value"> & { value: string }) {
  const [typing, setTyping] = useState(false);
  const problem = typing ? null : dateProblem(value);
  return (
    <>
      <input {...rest} type="date" min={DATE_MIN} max={DATE_MAX} value={value} aria-invalid={!!problem}
        className={className + (problem ? " border-red-500 bg-red-50 ring-1 ring-red-500" : "")}
        onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} />
      {problem && <span role="alert" className="mt-1 block text-xs font-medium text-red-700">{problem}.</span>}
    </>
  );
}
