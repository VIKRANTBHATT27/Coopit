import { Nurse, Patient } from "../models/index.js";
import deleteUserAvatar from "../infrastructure/cloudinary.js";
import APIError from "../utils/ApiError.utils.js";
import ApiResponse from "../utils/ApiResponse.utils.js";

export const handleCreatePatient = async (req, res, next) => {
    try {
        const { userId } = req.parsedParams;

        const alreadyExists = await Patient.exists({ userId }).lean();

        if (alreadyExists) {
            return next(
                new APIError(409, "Patient already exist with this emailId")
            );
        }

        const patient = await Patient.create({
            ...req.parsedBody,
            userId
        });

        return res.status(201).json({
            msg: "successfully created a patient",
            patientId: patient._id
        });
    } catch (err) {
        return next(err);
    }
};

export const handleGetPatients = async (req, res, next) => {
    const { staffId } = req.user;

    try {
        const allPatientData = await Promise.all([
            Nurse.countDocuments({ staffId }),
            Nurse.findOne({ staffId })
                .select("assignedPatients")
                .populate({
                    path: "assignedPatients",
                    select: "pfp_url bloodType allergies chronicConditions",
                    populate: {
                        path: "userId",
                        select: "firstName middleName lastName gender dateOfBirth"
                    }
                })
                .lean()
        ]);

        return res.status(200).json(
            new ApiResponse(
                200,
                allPatientData,
                allPatientData.length === 0 ? "No patients are assigned" : "successfully fetched all patient data"
            )
        );

    } catch (err) {
        return next(err);
    }
};

export const handlePatientLookup = async (req, res, next) => {
    try {
        const { patientId } = req.parsedParams;

        const patient = await Patient.findById(patientId)
            .populate({ path: "userId" })
            .lean();

        if (!patient) {
            return next(
                new APIError(404, "Patient record not found")
            );
        }

        return res.status(200).json({
            success: true,
            data: patient
        });

    } catch (err) {
        return next(err);
    }
};

export const handleUpdatePatient = async (req, res, next) => {
    try {
        const { patientId } = req.parsedParams;

        const patient = await Patient.findByIdAndUpdate(
            patientId,
            { $set: { ...req.parsedBody } },
            { returnDocument: "after", runValidators: true }
        );

        if (!patient) {
            return next(
                new APIError(404, "Patient record not found")
            );
        }

        return res.status(200).json({
            success: true,
            message: "successfully updated patient data",
            data: patient
        });

    } catch (err) {
        return next(err);
    }
};

export const handleUploadPatientAvatar = async (req, res, next) => {
    try {
        const { userId } = req.user;

        const patient = await Patient.findOneAndUpdate(
            { userId },
            {
                $set: {
                    pfp_url: req.pfpAvatarURL,
                    pfp_publicId: req.pfpAvatarPublicId
                }
            },
            { returnDocument: "after" }
        );

        if (!patient) {
            return next(
                new APIError(404, "Patient record not found")
            );
        }

        return res.status(200).json({
            success: true,
            msg: "successfully uploaded image",
            url: patient.pfp_url
        });
    } catch (err) {
        return next(err);
    }
};

export const handleDeleteAvatar = async (req, res, next) => {
    try {
        const { userId } = req.user;

        const patient = await Patient.findOne({ userId });

        if (!patient) {
            return next(
                new APIError(404, "Patient record not found")
            );
        }

        if (!patient.pfp_publicId) {
            return next(
                new APIError(400, "Doesn't have custom profile picture")
            );
        }

        const result = await deleteUserAvatar(patient.pfp_publicId);

        if (!result) {
            return next(
                new APIError(500, "Failed to delete avatar")
            );
        }

        patient.pfp_publicId = null;
        patient.pfp_url = "/public/default-pfp/default-patient.png";
        await patient.save();

        return res.status(200).json({
            message: "successfully deleted image"
        });
    } catch (err) {
        return next(err);
    }

};