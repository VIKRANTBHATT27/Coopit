import { z } from "zod";
import mongoose from "mongoose";

const mongooseObjectIdValidator = (fieldName) => z.string().trim()
    .refine((val) => mongoose.isValidObjectId(val), {
        message: `Invalid ObjectId for field ${fieldName}`
    });

const staffSchema = z.object({
    employeeId: z.string().trim()
        .regex(/^(NUR|REC|LAB|DOC|ADM)-\d{4}-\d{4}$/, {
            message: "Invalid employee ID format",
        }),

    department: z.enum([
        "ANESTHESIOLOGY",
        "CARDIOLOGY",
        "DERMATOLOGY",
        "EMERGENCY_MEDICINE",
        "ENDOCRINOLOGY",
        "GASTROENTEROLOGY",
        "GENERAL_MEDICINE",
        "GENERAL_SURGERY",
        "GYNECOLOGY_OBSTETRICS",
        "NEUROLOGY",
        "ONCOLOGY",
        "ORTHOPEDICS",
        "PEDIATRICS",
        "PSYCHIATRY",
        "PULMONOLOGY",
        "RADIOLOGY",
        "UROLOGY",
        "FRONT_DESK",
        "MANAGEMENT"
    ], {
        required_error: "Department query parameter is required",
        invalid_type_error: "Invalid hospital department selected"
    }),

    role: z.enum([
        "NURSE",
        "DOCTOR",
        "RECEPTIONIST",
        "LAB_TECHNICIAN",
        "OTHERS"
    ]),

    shift: z.enum(["DAY", "NIGHT"]),

    designation: z.string().trim().optional()
});

export const registrationSchema = z.object({
    body: staffSchema,

    params: z.object({
        userId: mongooseObjectIdValidator("User")
    })
});

export const getAllSchema = z.object({
    query: z.object({
        page: z.coerce.number().int().positive().default(1),
        limit: z.coerce.number().int().positive().default(12),
        role: z.enum([
            "NURSE",
            "DOCTOR",
            "RECEPTIONIST",
            "LAB_TECHNICIAN",
            "OTHERS"
        ]).optional(),
    })
});

export const roleChangeSchema = z.object({
    body: staffSchema.pick({ role: true }),

    params: z.object({
        staffId: mongooseObjectIdValidator("Staff")
    })
});

export const detailChangeSchema = z.object({
    body: staffSchema.omit({ role: true }),

    params: z.object({
        staffId: mongooseObjectIdValidator("Staff")
    })
});

export const staffIdSchema = z.object({
    params: z.object({
        staffId: mongooseObjectIdValidator("Staff")
    })
});

export const toggleStaffStatusSchema = z.object({
    body: z.object({
        status: z.enum(["ACTIVE", "INACTIVE"])
    }),

    params: z.object({
        staffId: mongooseObjectIdValidator("Staff")
    })
});

export const checkEmployeeId = z.object({
    params: staffSchema.pick({ employeeId: true })
});

export const getStaffByDept = z.object({
    query: z.object({
        department: staffSchema.shape.department,

        page: z.coerce.number().int().positive().default(1),

        limit: z.coerce.number().int().positive().default(6),
    })
});