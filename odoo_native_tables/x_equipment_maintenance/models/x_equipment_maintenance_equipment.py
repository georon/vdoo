from odoo import fields, models


class XEquipmentMaintenanceEquipment(models.Model):
    _name = "x_equipment_maintenance.equipment"
    _description = "Equipment"
    _inherit = ["mail.thread", "mail.activity.mixin"]

    name = fields.Char(string="Name", required=True)
    serial_number = fields.Char(string="Serial number")
    location = fields.Char(string="Location")
    purchase_date = fields.Date(string="Purchase date")
    cost = fields.Monetary(string="Cost")
    vendor_id = fields.Many2one("res.partner", string="Vendor")
    currency_id = fields.Many2one("res.currency", string="Currency", default=lambda self: self.env.company.currency_id)
    equipment_category_id = fields.Many2one("x_equipment_maintenance.equipment_category", string="Equipment category", group_expand="_read_group_expand_full")
