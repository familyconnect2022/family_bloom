'use strict';
// Input is normalized by the platform, after reading account preferences.
function reminderPlan(prefs, discovery) {
  return {
    calendar: !!(prefs.birthdays || prefs.memorials || prefs.events),
    history: !!(discovery && prefs.onThisDay),
  };
}
// One invocation per house and focus load. Do not retain a snapshot between loads.
function memberForLoad(familyId, uid, read) {
  let pending;
  return (family, user) => {
    if (family !== familyId || user !== uid || !family || !user)
      return Promise.reject(Error('NOTIFICATION_SCOPE_CHANGED'));
    if (!pending) pending = Promise.resolve().then(() => read(family, user));
    return pending;
  };
}
module.exports={reminderPlan,memberForLoad};
