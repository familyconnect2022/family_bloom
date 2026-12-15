import { useEffect, useMemo, useState } from "react";
import {useAuth} from "../../context/AuthContext";
import { familyGraphService } from "../../services/familyGraph/familyGraphService";
import type { FamilyPerson } from "../../types/familyGraph";

export function useFamilyPersonDirectory(familyId: string | null | undefined, enabled = true) {
  const {user,learningSessionEpoch,profileStatus,membershipStatus,singleSessionStatus,families}=useAuth();
  const role=families.find(f=>f.familyId===familyId)?.role;
  const scope=enabled&&user?.uid&&familyId&&learningSessionEpoch&&role&&profileStatus==="ready"&&membershipStatus==="ready"&&(singleSessionStatus==="active"||singleSessionStatus==="off")?JSON.stringify([user.uid,familyId,learningSessionEpoch,role]):null;
  const [loadedScope,setLoadedScope]=useState<string|null>(null);
  const [persons, setPersons] = useState<FamilyPerson[]>([]);
  const [loading, setLoading] = useState(!!familyId && enabled);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadedScope(scope);setPersons([]);
    setError(null);
    if (!familyId || !scope) { setLoading(false); return; }
    setLoading(true);
    familyGraphService.listDisplayPersons(familyId)
      .then((items) => {
        if (!cancelled) setPersons(items);
      })
      .catch((nextError) => {
        if (!cancelled) setError(nextError);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [scope, familyId]);

  const visible=useMemo(()=>scope&&scope===loadedScope?persons:[],[scope,loadedScope,persons]);
  const personById = useMemo(() => new Map(visible.map((person) => [person.id, person])), [visible]);
  return { persons:visible, personById, loading:!!scope&&(loadedScope!==scope||loading), error:scope===loadedScope?error:null };
}
