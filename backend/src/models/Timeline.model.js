import { model, Schema } from "mongoose";

const timelineSchema = new Schema({
    patientId: {
        type: Schema.Types.ObjectId,
        ref: "Patient",
        required: true,
    },

    medicalCaseId: {
        type: Schema.Types.ObjectId,
        ref: "medicalCase",
        required: true,
    },

    medicalConditionName: {
        type: String,
        required: true,
    },

    currentStatus: {
        type: String,
        enum: [
            "ACTIVE",
            "RECOVERED",
            "CHRONIC",
            "DECEASED"
        ],
        default: "ACTIVE",
    },

    eventData: {
        type: [
            {
                _id: false,

                eventType: {
                    type: String,
                    enum: [
                        'TIMELINE_CREATED',
                        'MEDICAL_CASE_UPDATED',
                        'CHECKUP_CREATED',
                        'CHECKUP_UPDATED',
                        'LAB_REPORT_UPLOADED',
                        'DICOM_UPLOADED',
                        'FOLLOW_UP_COMPLETED',
                        'MEDICATION_CHANGED',
                        'PRESCRIPTION_ADDED',       //future scope when only treatments's prop is updated
                    ],
                    required: true
                },

                performedByRole: {
                    type: String,
                    enum: [
                        'DOCTOR',
                        'NURSE',
                        'LAB_TECHNICIAN'
                    ],
                    required: true
                },

                performedBy: {
                    type: Schema.Types.ObjectId,
                    required: true,
                    refPath: "performedByReference"
                },

                performedByReference: {
                    type: String,
                    enum: [
                        "Nurse",
                        "Doctor",
                        "LabTechnician",
                    ],
                    required: true
                },

                eventReferenceId: {
                    type: Schema.Types.ObjectId,
                    required: true,
                    refPath: "eventReferenceModel"
                },

                eventReferenceModel: {
                    type: String,
                    enum: [
                        "Checkup",
                        "DicomStudy",
                        "LabReport",
                        "MedicalCase"
                    ],
                    required: true
                },

                note: {
                    type: String,
                    required: false
                },
            }
        ],
        required: true
    },

    startedAt: {
        type: Date,
        default: Date.now
    },

    endedAt: {
        type: Date,
        default: null
    },
});

const Timeline = model("Timeline", timelineSchema);
export default Timeline;