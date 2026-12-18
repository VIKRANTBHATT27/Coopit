import mongoose from "mongoose";
import { z } from "zod";

const mongooseObjectIdValidator = (fieldName) => z.string()
    .refine(val => mongoose.isValidObjectId(val), {
        message: `Invalid Object Id for ${fieldName}`
    });

export const getMedicalCaseSchema = z.object({
    query: z.object({
        page: z.coerce.number().int().positive().default(1),

        limit: z.coerce.number().int().positive().default(12),
    }),

    params: z.object({
        patientId: mongooseObjectIdValidator("Patient")
    })
})

export const createMedicalCaseSchema = z.object({
    body: z.object({
        doctorId: mongooseObjectIdValidator("Doctor").optional(),

        medicalConditionName: z.string().min(3).optional(),

        severity: z.enum(['MILD', 'MODERATE', 'SEVERE']),

        category: z.enum([
            'GENETIC',
            'DEFICIENCY',
            'INFECTIOUS',
            'NON_INFECTIOUS',
            'NON_COMMUNICABLE',
        ]).optional(),

        possibleCause: z.string().optional(),
    }),

    params: z.object({
        patientId: mongooseObjectIdValidator("Patient")
    })
}).superRefine(({ body }, ctx) => {
    if (body.doctorId !== undefined && body.medicalConditionName === undefined) {
        ctx.addIssue({
            path: ["body", "medicalConditionName"],
            message: "Medical condition name is required when doctorId is provided",
        });
    }
});

export const medicalCaseUpdationSchema = z.object({
    body: createMedicalCaseSchema.shape.body
        .omit({ doctorId: true })
        .partial(),

    params: z.object({
        medicalCaseId: mongooseObjectIdValidator("Medical Case"),
    })
});

export const changeNurseSchema = z.object({
    params: z.object({
        medicalCaseId: mongooseObjectIdValidator("Medical Case"),
        nurseId: mongooseObjectIdValidator("Nurse")
    })
});

export const medicalCaseDoctorSchema = z.object({
    body: z.object({
        medicalConditionName: z.string().min(3)
    }),

    params: z.object({
        medicalCaseId: mongooseObjectIdValidator("Medical Case"),
        doctorId: mongooseObjectIdValidator("Doctor"),
    })
});

export const medicalCaseIdSchema = z.object({
    params: z.object({
        medicalCaseId: mongooseObjectIdValidator("Medical Case")
    }),

    query: z.object({
        page: z.coerce.number().int().positive().default(1),

        limit: z.coerce.number().int().positive().default(5)
    })
});