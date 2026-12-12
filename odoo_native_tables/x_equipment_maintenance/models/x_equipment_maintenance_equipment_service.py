from odoo import fields, models


class XEquipmentMaintenanceEquipmentService(models.Model):
    _name = "x_equipment_maintenance.equipment_service"
    _description = "Equipment Service"
    _inherit = ["mail.thread", "mail.activity.mixin"]

    name = fields.Many2one("x_equipment_maintenance.equipment", string="Equipment", required=True, ondelete="restrict")
    target_date = fields.Datetime(string="Target Date")
