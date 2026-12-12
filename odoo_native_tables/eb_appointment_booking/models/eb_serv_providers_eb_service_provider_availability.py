from odoo import fields, models


class EbServProvidersEbServiceProviderAvailability(models.Model):
    _name = "eb_serv_providers.eb_service_provider_availability"
    _description = "Eb Service Provider Availability"

    name = fields.Char(string="Name")
    parent_eb_service_provider_availability_id = fields.Char(string="Parent Eb Service Provider Availability")
