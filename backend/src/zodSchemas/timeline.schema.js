import mongoose from "mongoose";
import { z } from "zod";

const mongooseObjectIdValidator = (fieldName) => z.string()
    .refine(val => mongoose.isValidObjectId(val), {
        message: `Invalid ${fieldName}'s mongoose-Id`
    });

const eventDataSchema = z.object({
    eventType: z.enum([
        'CHECKUP_CREATED',
        'DICOM_UPLOADED',
        'REPORT_UPLOADED',
        'TIMELINE_CREATED',
        'MEDICATION_CHANGED',
        'MEDICAL_CASE_UPDATED',
        'FOLLOW_UP_COMPLETED',
        'PRESCRIPTION_ADDED',
    ]),

    note: z.string().optional(),
});

export const getTimelineSchema = z.object({
    params: z.object({
        patientId: mongooseObjectIdValidator("Patient"),
        medicalCaseId: mongooseObjectIdValidator("Medical Case"),
    })
});

export const createPatientTimelineSchema = z.object({
    body: z.object({
        medicalConditionName: z.string(),

        currentStatus: z.enum([
            "ACTIVE",
            "RECOVERED",
            "CHRONIC",
            "DECEASED"
        ]).default("ACTIVE"),
    }),

    params: z.object({
        patientId: mongooseObjectIdValidator("Patient"),
        medicalCaseId: mongooseObjectIdValidator("Medical Case"),
    })
});

export const updatePatientTimelineSchema = z.object({
    body: createPatientTimelineSchema.shape.body
        .extend({
            eventReferenceModel: z.enum([
                "Checkup",
                "DicomStudy",
                "LabReport",
            ]),

            eventType: z.enum([
                'TIMELINE_CREATED',
                'MEDICAL_CASE_UPDATED',
                'CHECKUP_CREATED',
                'CHECKUP_UPDATED',
                'LAB_REPORT_UPLOADED',
                'DICOM_UPLOADED',
                'FOLLOW_UP_COMPLETED',
                'MEDICATION_CHANGED',
                'PRESCRIPTION_ADDED',
            ]),

            eventReferenceId: z.string(),
        }).refine((data) => {
            return mongooseObjectIdValidator(data.eventReferenceModel);
        }, {
            message: "Invalid event reference ID",
            path: ["eventReferenceId"],
        }),

    params: z.object({
        patientId: mongooseObjectIdValidator("Patient"),
        medicalCaseId: mongooseObjectIdValidator("Medical Case"),
    })
});

export const addEventDataSchema = z.object({
    timelineId: mongooseObjectIdValidator("Timeline"),
    eventData: eventDataSchema
});