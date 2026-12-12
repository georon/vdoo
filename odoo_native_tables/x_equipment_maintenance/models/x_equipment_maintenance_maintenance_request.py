from odoo import fields, models


class XEquipmentMaintenanceMaintenanceRequest(models.Model):
    _name = "x_equipment_maintenance.maintenance_request"
    _description = "Maintenance request"
    _inherit = ["mail.thread", "mail.activity.mixin"]

    name = fields.Char(string="Subject", required=True)
    equipment_id = fields.Many2one("x_equipment_maintenance.equipment", string="Equipment", required=True, ondelete="restrict")
    requested_by_id = fields.Many2one("res.users", string="Requested by")
    request_date = fields.Date(string="Request date")
    scheduled_date = fields.Datetime(string="Scheduled date")
    priority = fields.Selection([("low", "Low"), ("normal", "Normal"), ("high", "High")], string="Priority")
    repair_cost = fields.Monetary(string="Repair cost")
    description = fields.Text(string="Description")
    state = fields.Selection([("new", "New"), ("in_progress", "In progress"), ("repaired", "Repaired"), ("scrapped", "Scrapped")], string="Status", tracking=True, group_expand=True, default="new")
    currency_id = fields.Many2one("res.currency", string="Currency", default=lambda self: self.env.company.currency_id)
    tag_ids = fields.Many2many("x_equipment_maintenance.tag", relation="x_equipment_maintenance_maintenance_request_tag_ids_rel", column1="maintenance_request_id", column2="tag_id", string="Tags")
    technician_id = fields.Many2one("hr.employee", string="Technician")
    spare_part_ids = fields.One2many("x_equipment_maintenance.spare_part", "maintenance_request_id", string="Spare parts")

    def action_in_progress(self):
        self.write({"state": "in_progress"})
        return True

    def action_repaired(self):
        self.write({"state": "repaired"})
        return True

    def action_scrapped(self):
        self.write({"state": "scrapped"})
        return True

    def action_new(self):
        self.write({"state": "new"})
        return True
