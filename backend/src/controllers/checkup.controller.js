import mongoose from "mongoose";
import { Checkup, LabTechnician, MedicalCase, Timeline } from "../models/index.js";
import APIError from "../utils/ApiError.utils.js";
import ApiResponse from "../utils/ApiResponse.utils.js";

export const handleGetCheckups = async (req, res, next) => {
    const { medicalCaseId } = req.parsedParams;

    const { page, limit } = req.parsedQuery;
    const skip = (page - 1) * limit;
    
    try {
        const medicalCase = await MedicalCase.exists({ _id: medicalCaseId });

        if (!medicalCase) {
            return next(
                new APIError(404, "No medical case record found")
            );
        }
        
        const filter = { medicalCaseId };

        const [totalCount, checkupRecords] = await Promise.all([
            Checkup.countDocuments(filter),
            Checkup.find(filter)
                .populate([
                    {
                        path: "patientId",
                        select: "-pfp_publicId",
                        populate: {
                            path: "userId",
                            select: "firstName middleName lastName gender role"
                        }
                    },
                    {
                        path: "doctorId",
                        select: "-assignedMedicalCases -licenseNumber -pfp_publicId",
                        populate: {
                            path: "staffId",
                            select: "employeeId department role shift",
                            populate: {
                                path: "userId",
                                select: "firstName middleName lastName"
                            }
                        }
                    }
                ])
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean()
        ]);

        return res.status(200).json(
            new ApiResponse(
                200,
                checkupRecords,
                "check-ups records feteched successfully",
                {
                    totalCount,
                    page,
                    limit,
                    totalPages: Math.ceil(totalCount / limit),
                    hasNextPage: page < Math.ceil(totalCount / limit),
                    hasPrevPage: page > 1
                }
            )
        );

    } catch (err) {
        return next(err);
    }
};

export const handleCreateCheckup = async (req, res, next) => {
    const { medicalCaseId } = req.parsedParams;
    const { roleRefId } = req.user;

    const session = await mongoose.startSession();

    try {
        await session.withTransaction(async () => {
            const medicalCase = await MedicalCase.findById(medicalCaseId)
                .select("patientId diagnosedBy timelineId")
                .session(session);

            if (!medicalCase) {
                return next(
                    new APIError(404, "No medical case record found")
                );
            }

            if (!medicalCase.diagnosedBy) {
                return next(
                    new APIError(400, "No doctor is assigned to this medical case.")
                );
            }

            const { patientId, diagnosedBy: doctorId } = medicalCase;

            const [checkupRecord] = await Checkup.create([
                {
                    ...req.parsedBody,
                    visitDate: Date.now(),
                    medicalCaseId,
                    patientId,
                    doctorId
                }
            ], { session });

            await Timeline.findOneAndUpdate(
                { medicalCaseId },
                {
                    $push: {
                        eventData: {
                            eventType: "CHECKUP_CREATED",
                            performedByRole: "NURSE",
                            performedBy: roleRefId,
                            performedByReference: "Nurse",
                            eventReferenceId: checkupRecord._id,
                            eventReferenceModel: "Checkup"
                        }
                    }
                },
                { session }
            );

            return res.status(201).json(
                new ApiResponse(
                    201,
                    {
                        checkupRecord
                    },
                    "Successfully created a checkup record"
                )
            );
        });
    } catch (err) {
        return next(err);
    } finally {
        await session.endSession();
    }
};

export const handleUpdateCheckup = async (req, res, next) => {
    const { checkupId } = req.parsedParams;

    const { roleRefId } = req.user;

    const session = await mongoose.startSession();

    try {
        await session.withTransaction(async () => {
            const checkupRecord = await Checkup.findByIdAndUpdate(
                checkupId,
                { $set: { ...req.parsedBody } },
                { session, returnDocument: "after", runValidators: true }
            );

            if (!checkupRecord) {
                throw new APIError(404, "No checkup record found")
            }

            await Timeline.findOneAndUpdate(
                { medicalCaseId: checkupRecord.medicalCaseId },
                {
                    $push: {
                        eventData: {
                            eventType: "CHECKUP_UPDATED",
                            performedByRole: "NURSE",
                            performedBy: roleRefId,
                            performedByReference: "Nurse",
                            eventReferenceId: checkupRecord._id,
                            eventReferenceModel: "Checkup"
                        }
                    }
                },
                { session }
            );

            return res.status(201).json(
                new ApiResponse(
                    201,
                    {
                        checkupRecord
                    },
                    "Successfully updated a checkup record"
                )
            );
        });
    } catch (err) {
        return next(err);
    } finally {
        await session.abortTransaction();
    }
};

export const handleAssignCheckup = async (req, res, next) => {
    try {
        const { checkupId, labTechId } = req.parsedParams;

        const [checkupRecord, labTechRecord] = await Promise.all([
            Checkup.exists({ _id: checkupId }),
            LabTechnician.findOne({ _id: labTechId })
                .select("-pfp_publicId")
                .populate({
                    path: "staffId",
                    populate: {
                        path: "userId",
                        select: "firstName middleName lastName"
                    }
                })
        ]);

        if (!checkupRecord) {
            return next(
                new APIError(404, "No checkup record found")
            );
        }

        if (!labTechRecord) {
            return next(
                new APIError(404, "No lab technician record found")
            );
        }

        labTechRecord.assignedCheckups.addToSet(checkupId);
        await labTechRecord.save({ validateBeforeSave: false });

        const labTechResponse = labTechRecord.toObject();
        delete labTechResponse.assignedCheckups;

        return res.status(200).json(
            new ApiResponse(
                200,
                labTechResponse,
                "Successfully updated checkup record"
            )
        );

    } catch (err) {
        return next(err);
    }
};