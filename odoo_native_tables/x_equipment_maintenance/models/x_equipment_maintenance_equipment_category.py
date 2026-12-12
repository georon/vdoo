from odoo import fields, models


class XEquipmentMaintenanceEquipmentCategory(models.Model):
    _name = "x_equipment_maintenance.equipment_category"
    _description = "Equipment category"

    name = fields.Char(string="Name", required=True)
