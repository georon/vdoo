from odoo import fields, models


class XEquipmentMaintenanceTag(models.Model):
    _name = "x_equipment_maintenance.tag"
    _description = "Tag"

    name = fields.Char(string="Name", required=True)
