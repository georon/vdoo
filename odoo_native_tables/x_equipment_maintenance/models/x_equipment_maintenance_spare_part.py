from odoo import fields, models


class XEquipmentMaintenanceSparePart(models.Model):
    _name = "x_equipment_maintenance.spare_part"
    _description = "Spare part"
    _rec_name = "notes"

    maintenance_request_id = fields.Many2one("x_equipment_maintenance.maintenance_request", string="Maintenance request", required=True, ondelete="cascade")
    product_id = fields.Many2one("product.product", string="Product", required=True, ondelete="restrict")
    quantity = fields.Float(string="Quantity")
    notes = fields.Char(string="Notes")
