import mongoose from "mongoose";
import { Checkup, DicomStudy, LabReport, MedicalCase, Patient, Timeline } from "../models/index.js";
import APIError from "../utils/ApiError.utils.js";
import ApiResponse from "../utils/ApiResponse.utils.js";

export const handleGetTimelines = async (req, res, next) => {
    try {
        const { roleRefId } = req.user;

        const allTimelines = await Timeline.find({ patientId: roleRefId });

        return res.status(200).json({
            message: allTimelines.length === 0 ? "No timeline record present" : "all timeline record fetched",
            data: allTimelines
        })

    } catch (err) {
        return next(err);
    }
};

export const handleGetPatientTimeline = async (req, res, next) => {
    try {
        const { roleRefId } = req.user;
        const { patientId, medicalCaseId } = req.parsedParams;

        const [patientRecord, medicalCaseRecord] = await Promise.all([
            Patient.exists({ _id: patientId }),
            MedicalCase.exists({
                _id: medicalCaseId,
                assistedBy: roleRefId,
                patientId,
            })
        ]);

        if (!patientRecord) {
            return next(
                new APIError(404, "No patient record found")
            );
        }

        if (!medicalCaseRecord) {
            return next(
                new APIError(404, "Medical case not found or you do not have access to this case")
            );
        }

        const timelineRecord = await Timeline.findOne({
            patientId,
            medicalCaseId
        });

        if (!timelineRecord) {
            return next(
                new APIError(404, "No timeline record found for this patient")
            );
        }

        return res.status(200).json({
            message: "timeline events for the patient",
            data: timelineRecord
        });

    } catch (err) {
        return next(err);
    }
};


export const handleCreatePatientTimeline = async (req, res, next) => {
    const { roleRefId } = req.user;
    const { patientId, medicalCaseId } = req.parsedParams;

    const session = await mongoose.startSession();

    try {
        const transactionResult = await session.withTransaction(async () => {
            const [patient, medicalCase] = await Promise.all([
                Patient.exists({ _id: patientId }).session(session),
                MedicalCase.findOne({
                    _id: medicalCaseId,
                    assistedBy: roleRefId,
                    patientId,
                }).select("timelineId")
                    .session(session)
            ]);

            if (!patient) {
                throw new APIError(404, "Patient record not found");
            }

            if (!medicalCase) {
                throw new APIError(404, "Medical Case not found");
            }

            if (medicalCase.timelineId) {
                throw new APIError(400, "Patient Timeline already exists");
            }

            const [timelineRecord] = await Timeline.create([
                {
                    patientId,
                    medicalCaseId,
                    medicalConditionName,
                    currentStatus,
                    startedAt: Date.now(),
                    eventData: {
                        eventType,
                        performedByRole: "NURSE",
                        performedBy: roleRefId,
                        performedByReference: "Nurse",
                        eventReferenceId: medicalCaseId,
                        eventReferenceModel: "MedicalCase",
                    }
                }
            ], { session });

            await timelineRecord.populate({
                path: "patientId",
                select: "-pfp_publicId",
                populate: {
                    path: "userId",
                    select: "firstName middleName lastName"
                }
            });

            medicalCase.timelineId = timelineRecord._id;
            await medicalCase.save({ session, validateBeforeSave: false });

            return { timelineRecord, medicalCase };
        });

        if (!transactionResult) {
            throw new APIError(500, "Timeline creation could not be completed");
        }

        return res.status(201).json(
            new ApiResponse(
                201,
                transactionResult,
                "Successfully created a patient timeline with given medical case",
            )
        );

    } catch (err) {
        return next(err);
    } finally {
        await session.endSession();
    }
};

export const handleUpdatePatientTimeline = async (req, res, next) => {
    const { roleRefId } = req.user;
    const { patientId, medicalCaseId } = req.parsedParams;

    const {
        eventReferenceId,
        eventReferenceModel,
        medicalConditionName,
        currentStatus,
        eventType,
    } = req.parsedBody;

    try {
        const [patient, medicalCase] = await Promise.all([
            Patient.exists({ _id: patientId }),
            MedicalCase.exists({
                _id: medicalCaseId,
                assistedBy: roleRefId,
                patientId,
            })
        ]);

        if (!patient) {
            return next(
                new APIError(404, "Patient record not found")
            );
        }

        if (!medicalCase) {
            return next(
                new APIError(404, "Medical Case not found")
            );
        }

        const eventModel = {
            Checkup,
            DicomStudy,
            LabReport,
        }[eventReferenceModel];

        const eventData = await eventModel.exists({
            _id: eventReferenceId,
            medicalCaseId,
            patientId
        });

        if (!eventData) {
            return next(
                new APIError(404, `${eventReferenceModel} record not found`)
            );
        }

        const timeline = await Timeline.findOneAndUpdate(
            {
                patientId,
                medicalCaseId,
            },
            {
                $set: {
                    medicalConditionName,
                    currentStatus,
                },
                $push: {
                    eventData: {
                        eventType,
                        performedByRole: "NURSE",
                        performedBy: roleRefId,
                        performedByReference: "Nurse",
                        eventReferenceId,
                        eventReferenceModel,
                    }
                }
            },
            { returnDocument: "after", runValidators: true }
        );

        return res.status(201).json(
            new ApiResponse(
                201,
                timeline,
                "Successfully updated patient timeline with given medical case"
            )
        );

    } catch (err) {
        return next(err);
    }
};
