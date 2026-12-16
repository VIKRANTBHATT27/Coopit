import mongoose from "mongoose";
import { Nurse, Doctor, MedicalCase, Patient, Timeline } from "../models/index.js";
import APIError from "../utils/ApiError.utils.js";
import ApiResponse from "../utils/ApiResponse.utils.js";

export const handleGetMedicalCase = async (req, res, next) => {
    try {
        const { medicalCaseId } = req.parsedParams;

        const medicalCase = await MedicalCase.findById(medicalCaseId);

        if (!medicalCase) {
            return next(
                new APIError(404, "No medicalCase record found")
            );
        }

        return res.status(200).json({
            message: "medical record fetched",
            data: medicalCase
        });
    } catch (err) {
        return next(err);
    }
};

export const handleGetNurseMedicalCases = async (req, res, next) => {
    const { page, limit } = req.parsedQuery;
    const { patientId } = req.parsedParams;
    const { roleRefId } = req.user;

    const skip = (page - 1) * limit;

    const filter = {
        patientId,
        assistedBy: roleRefId
    };

    try {
        const patient = await Patient.exists({ _id: patientId });
        if (!patient) {
            return next(
                new APIError(404, "No patient record found")
            );
        }


        const [total, nurseMedicalCases] = await Promise.all([
            MedicalCase.countDocuments(filter),
            MedicalCase.find(filter)
                .skip(skip)
                .limit(limit)
                .sort({ createdAt: -1 })
                .populate([
                    {
                        path: "patientId",
                        populate: {
                            path: "userId",
                            select: "firstName middleName lastName gender role"
                        }
                    },
                    {
                        path: "diagnosedBy",
                        select: "-assignedMedicalCases -licenseNumber",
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
        ]);

        return res.status(200).json(
            new ApiResponse(
                200,
                nurseMedicalCases,
                nurseMedicalCases.length === 0 ? "no medical cases exist yet" : "successfully feteched all medical cases",
                {
                    total,
                    page,
                    limit,
                    totalPages: Math.ceil(total / limit),
                    hasNextPage: page < Math.ceil(total / limit),
                    hasPrevPage: page > 1
                }
            )
        );

    } catch (err) {
        return next(err);
    }
};

export const handleGetDoctorMedicalCases = async (req, res, next) => {
    try {
        const { staffId } = req.user;

        const doctor = await Doctor.findOne({ staffId });

        const allMedicalCase = [];

        for (const medicalCaseId of doctor.assignedMedicalCases) {
            const medicalCase = await MedicalCase.findById(medicalCaseId)
                .populate({
                    path: "patientId",
                    populate: {
                        path: "userId",
                        select: "fullName gender dateOfBirth"
                    }
                });

            allMedicalCase.push(medicalCase);
        }

        if (allMedicalCase.length === 0) {
            return res.status(200).json({
                message: "No medical cases found",
            });
        }

        return res.status(200).json({
            message: "All medical cases",
            data: allMedicalCase
        });

    } catch (err) {
        return next(err);
    }
};

export const handleApproveMedicalCase = async (req, res, next) => {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const { roleRefId } = req.user;
        const { medicalCaseId } = req.parsedParams;

        // const [doctor, medicalCase] = await Promise.all([

        // ]);

        const medicalCase = await MedicalCase.findOneAndUpdate(
            {
                medicalCaseId,
                diagnosedBy: roleRefId,
            },
            { $set: { isApproved: true } },
            { session }
        );

        if (!medicalCase) {
            return next(
                new APIError(404, "No medical case record found")
            );
        }

        await Doctor.findByIdAndUpdate(
            roleRefId,
            { $pull: { assignedMedicalCases: medicalCaseId } },
            { session }
        );

        await session.commitTransaction();

        return res.status(200).json({
            message: "Successfully approved the medical case"
        });

    } catch (err) {
        await session.abortTransaction();

        return next(err);
    } finally {
        await session.endSession();
    }
};

export const handleCreateMedicalCase = async (req, res, next) => {
    const { roleRefId } = req.user;
    const { patientId } = req.parsedParams;
    const { doctorId, medicalConditionName } = req.parsedBody;

    const session = await mongoose.startSession();

    try {
        let medicalCase;
        let timelineEvent = null;

        await session.withTransaction(async () => {
            const patient = await Patient.exists({ _id: patientId }).session(session);
            if (!patient) {
                throw new APIError(404, "No patient record found");
            }

            if (doctorId) {
                const doctor = await Doctor.exists({ _id: doctorId }).session(session);
                if (!doctor) {
                    throw new APIError(404, "No doctor record found");
                }
            }

            [medicalCase] = await MedicalCase.create(
                [{
                    ...req.parsedBody,
                    patientId,
                    assistedBy: roleRefId,
                    diagnosedBy: doctorId || null,
                    timelineId: null
                }],
                { session, runValidators: true }
            );

            if (doctorId) {
                const updatedDoctor = await Doctor.findByIdAndUpdate(
                    doctorId,
                    { $addToSet: { assignedMedicalCases: medicalCase._id } },
                    { session, runValidators: true, returnDocument: "after" }
                );
                if (!updatedDoctor) {
                    throw new APIError(500, "Failed to assign the medical case to the doctor");
                }

                [timelineEvent] = await Timeline.create(
                    [{
                        patientId,
                        medicalCaseId: medicalCase._id,
                        medicalConditionName,
                        eventData: [{
                            eventType: "TIMELINE_CREATED",
                            performedByRole: "NURSE",
                            performedBy: roleRefId,
                            performedByReference: "Nurse",
                            eventReferenceId: medicalCase._id,
                            eventReferenceModel: "MedicalCase"
                        }]
                    }],
                    { session, runValidators: true }
                );

                medicalCase.timelineId = timelineEvent._id;
                await medicalCase.save({
                    session,
                    validateBeforeSave: false
                });
            }
        });

        return res.status(201).json(
            new ApiResponse(
                201,
                {
                    medicalCase,
                    timelineEvent
                },
                "Medical case successfully created",
            )
        );
    } catch (err) {
        return next(err);
    } finally {
        await session.endSession();
    }
};

export const handleUpdateMedicalCase = async (req, res, next) => {
    const { roleRefId } = req.user;
    const { medicalCaseId } = req.parsedParams;

    const session = await mongoose.startSession();

    try {
        const medicalCase = await MedicalCase.exists({ _id: medicalCaseId });

        if (!medicalCase) {
            return next(
                new APIError(404, "No medical case record found")
            );
        }

        let updatedMedicalCase;

        await session.withTransaction(async () => {
            updatedMedicalCase = await MedicalCase.findByIdAndUpdate(
                medicalCaseId,
                { ...req.parsedBody },
                { returnDocument: "after", runValidators: true, session }
            ).populate([
                {
                    path: "patientId",
                    select: "-pfp_publicId",
                    populate: {
                        path: "userId",
                        select: "firstName middleName lastName gender role"
                    }
                },
                {
                    path: "diagnosedBy",
                    select: "-assignedMedicalCases -licenseNumber pfp_publicId",
                    populate: {
                        path: "staffId",
                        select: "employeeId department role shift",
                        populate: {
                            path: "userId",
                            select: "firstName middleName lastName"
                        }
                    }
                }
            ]);

            await Timeline.findOneAndUpdate(
                { medicalCaseId },
                {
                    $push: {
                        eventData: {
                            eventType: "MEDICAL_CASE_UPDATED",
                            performedByRole: "NURSE",
                            performedBy: roleRefId,
                            performedByReference: "Nurse",
                            eventReferenceId: updatedMedicalCase._id,
                            eventReferenceModel: "MedicalCase"
                        }
                    }
                },
                { session }
            );
        });

        return res.status(200).json(
            new ApiResponse(
                200,
                updatedMedicalCase,
                "Medical Case record updated successfully"
            )
        );

    } catch (err) {
        return next(err);
    } finally {
        await session.endSession();
    }
};

export const handleAssignDoctorMedicalCase = async (req, res, next) => {
    const { roleRefId } = req.user;
    const { medicalCaseId, doctorId } = req.parsedParams;

    const session = await mongoose.startSession();
    
    try {
        let medicalCase, doctorRecord;

        await session.withTransaction(async () => {
            [medicalCase, doctorRecord] = await Promise.all([
                MedicalCase.findById(medicalCaseId).session(session),
                Doctor.findById(doctorId)
                    .select("-pfp_publicId -licenseNumber")
                    .populate({
                        path: "staffId",
                        populate: {
                            path: "userId",
                            select: "firstName middleName lastName"
                        }
                    })
                    .session(session)
            ]);

            if (!medicalCase) {
                throw new APIError(404, "Medical case record not found");
            }

            if (!doctorRecord) {
                throw new APIError(404, "Doctor record not found");
            }

            if (
                medicalCase.diagnosedBy
                && doctorRecord._id.toString() === medicalCase.diagnosedBy.toString()
            ) {
                throw new APIError(
                    400,
                    "The same doctor is already assigned to this medical case"
                );
            }

            if (!medicalCase.diagnosedBy) {
                const { medicalConditionName } = req.parsedBody;

                const [timelineEvent] = await Timeline.create(
                    [{
                        patientId: medicalCase.patientId,
                        medicalCaseId: medicalCase._id,
                        medicalConditionName,
                        eventData: [{
                            eventType: "TIMELINE_CREATED",
                            performedByRole: "NURSE",
                            performedBy: roleRefId,
                            performedByReference: "Nurse",
                            eventReferenceId: medicalCase._id,
                            eventReferenceModel: "MedicalCase"
                        }]
                    }],
                    { session, runValidators: true }
                );

                medicalCase.timelineId = timelineEvent._id;
            } else {
                await Doctor.findOneAndUpdate(
                    { _id: medicalCase.diagnosedBy },
                    { $pull: { assignedMedicalCases: medicalCase._id } },
                    { session, runValidators: false }
                );
            }

            medicalCase.diagnosedBy = doctorRecord._id;
            await medicalCase.save({ session, validateBeforeSave: false });

            doctorRecord.assignedMedicalCases.addToSet(medicalCase._id);
            await doctorRecord.save({ session, validateBeforeSave: false });
        });

        const doctorResponse = doctorRecord.toObject();
        delete doctorResponse.assignedMedicalCases;

        return res.status(200).json(
            new ApiResponse(
                200,
                { medicalCase, doctorRecord: doctorResponse },
                "Successfully assigned medical case to the doctor"
            )
        );
    } catch (err) {
        return next(err);
    } finally {
        await session.endSession();
    }
};

export const handleChangeNurse = async (req, res, next) => {
    const { roleRefId } = req.user;
    const { nurseId, medicalCaseId } = req.parsedParams;
    
    const session = await mongoose.startSession();
    let updatedMedicalCase;

    try {
        await session.withTransaction(async () => {
            const [nurseExists, medicalCaseExists] = await Promise.all([
                Nurse.exists({ _id: nurseId }).session(session),
                MedicalCase.exists({
                    _id: medicalCaseId,
                    assistedBy: roleRefId
                }).select("assistedBy").session(session)
            ]);

            if (!nurseExists) {
                throw new APIError(404, "Nurse record not found");
            }

            if (!medicalCaseExists) {
                throw new APIError(404, "Either medical case not found or it is not assigned to you");
            }

            if (nurseExists._id.toString() === medicalCaseExists.assistedBy.toString()) {
                throw new APIError(400, "Nurse ID matches the logged-in nurse");
            }

            updatedMedicalCase = await MedicalCase.findByIdAndUpdate(
                medicalCaseId,
                { $set: { assistedBy: nurseExists._id } },
                { returnDocument: "after", runValidators: true, session }
            ).populate([
                {
                    path: "patientId",
                    select: "pfp_url",
                    populate: {
                        path: "userId",
                        select: "firstName middleName lastName emailId gender"
                    }
                },
                {
                    path: "assistedBy",
                    select: "-assignedPatients -qualification -pfp_publicId",
                   
                    populate: {
                        path: "staffId",
                        populate: {
                            path: "userId",
                            select: "firstName middleName lastName"
                        }
                    }
                },
                {
                    path: "diagnosedBy",
                    select: "-assignedMedicalCases -pfp_publicId",
                    populate: {
                        path: "staffId",
                        populate: {
                            path: "userId",
                            select: "firstName middleName lastName"
                        }
                    }
                }
            ]).session(session);
        });

        return res.status(200).json(
            new ApiResponse(
                200,
                updatedMedicalCase,
                "New nurse is added to the medical case.",
            )
        );

    } catch (err) {
        return next(err);
    } finally {
        await session.endSession();
    }
};
