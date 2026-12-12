"use client";

import { useCallback, useEffect, useState } from "react";
import { KEYS, readLocal, writeLocal } from "@/lib/storage";
import { DEFAULT_STORE, storeById, type Store, type StoreId } from "@/lib/domain/supermarkets";

/** Which supermarket this person shops at online, remembered on this device. Sainsbury's until changed. */
export function useShopStore(): [Store, (id: StoreId) => void] {
  const [id, setId] = useState<StoreId>(DEFAULT_STORE);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setId(storeById(readLocal(KEYS.shopStore)).id);
  }, []);
  const choose = useCallback((next: StoreId) => {
    writeLocal(KEYS.shopStore, next);
    setId(next);
  }, []);
  return [storeById(id), choose];
}
