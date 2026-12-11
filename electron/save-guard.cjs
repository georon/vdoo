// Stops a plain ER diagram from being saved over a .vdoomodel that holds Odoo models: the diagram has no `odoo` part, so
// the models, their settings and roles would be lost (the .vdooview next to it would then point at nothing).

/** The number of Odoo models `existingText` holds that saving `nextText` over it would erase; 0 when nothing is lost. */
function erasedModels(existingText, nextText) {
  let existing, next;
  try { existing = JSON.parse(existingText); } catch { return 0; }
  const models = existing && typeof existing === "object" && existing.odoo && Array.isArray(existing.odoo.models) ? existing.odoo.models.length : 0;
  if (!models) return 0;
  try { next = JSON.parse(nextText); } catch { return models; }
  return next && typeof next === "object" && next.odoo ? 0 : models;
}

module.exports = { erasedModels };
