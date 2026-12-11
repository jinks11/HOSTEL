import { useCallback, useEffect, useState } from "react";
import { getApiError, getHostelBlock } from "../lib/api";
import { useAvailabilityRefresh } from "./useForegroundRefresh";

export function useApplicationHostel(hostelId, refreshEnabled = true) {
  const [hostel, setHostel] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (isCurrent) => {
    if (typeof hostelId !== "string" || !/^[1-9][0-9]*$/.test(hostelId)
      || !Number.isSafeInteger(Number(hostelId))) {
      setError("Choose a hostel before applying.");
      setLoading(false);
      return;
    }

    try {
      const { data } = await getHostelBlock(hostelId);
      if (!isCurrent()) return;
      setHostel(data);
      setError("");
    } catch (failure) {
      if (!isCurrent()) return;
      if (failure.response?.status === 404) setHostel(null);
      setError(getApiError(failure, "Could not check this hostel's availability."));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [hostelId]);

  useEffect(() => {
    let active = true;
    setHostel(null);
    setError("");
    setLoading(true);
    load(() => active);
    return () => { active = false; };
  }, [load]);

  useAvailabilityRefresh(load, refreshEnabled && Boolean(hostel));

  return { hostel, error, loading };
}
