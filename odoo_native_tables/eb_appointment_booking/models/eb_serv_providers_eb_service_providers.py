from odoo import fields, models


class EbServProvidersEbServiceProviders(models.Model):
    _name = "eb_serv_providers.eb_service_providers"
    _description = "Eb Service Providers"

    state = fields.Char(string="State")
    name = fields.Char(string="Name")
    phone = fields.Char(string="Phone")
    on_leave = fields.Char(string="On Leave")
    eb_services_id = fields.Char(string="Eb Services")

    def action_validated(self):
        self.write({"state": "validated"})
        return True

    def action_inactive(self):
        self.write({"state": "inactive"})
        return True

    def action_new(self):
        self.write({"state": "new"})
        return True
